"""Submit one UUAPI Images request, or validate local inputs with --dry-run."""

import argparse
import base64
import getpass
import io
import ipaddress
import json
import os
from pathlib import Path
import re
import socket
import sys
from http.client import HTTPException
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from PIL import Image


API = "https://uuapi.net/v1/images/"
MODEL = "gpt-image-2.6-sunburst"
MAX_BYTES = 32 << 20


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def inspect_image(raw):
    if len(raw) > MAX_BYTES:
        raise ValueError("图片超过 32 MiB")
    try:
        with Image.open(io.BytesIO(raw), formats=["PNG", "WEBP", "JPEG"]) as im:
            if im.width * im.height > 16_777_216 or getattr(im, "is_animated", False):
                raise ValueError("仅支持不超过 16777216 像素的静态图")
            im.load()
            return im.format, im.size, "A" in im.getbands()
    except (OSError, SyntaxError, Image.DecompressionBombError):
        raise ValueError("无法读取图片，请使用 PNG、JPEG 或 WebP") from None


def reference(path, mask_size=None):
    with Path(path).open("rb") as f:
        raw = f.read(MAX_BYTES + 1)
    fmt, size, alpha = inspect_image(raw)
    if mask_size and (size != mask_size or fmt != "PNG" or not alpha):
        raise ValueError("蒙版应为带 Alpha 通道的 PNG，尺寸与第一张参考图相同")
    encoded = base64.b64encode(raw).decode("ascii")
    return {"image_url": f"data:image/{fmt.lower()};base64,{encoded}"}, size


def prepare(prompt, images=(), mask=None, model=MODEL, size="1024x1024", response_format="b64_json"):
    if not prompt.strip() or not model.strip():
        raise ValueError("提示词或模型不能为空")
    if not re.fullmatch(r"[1-9]\d{2,3}x[1-9]\d{2,3}|auto", size):
        raise ValueError("尺寸格式应为 宽x高 或 auto")
    if response_format not in ("b64_json", "url"):
        raise ValueError("返回格式应为 b64_json 或 url")
    payload = dict(model=model, prompt=prompt.strip(), size=size, response_format=response_format)
    if images:
        refs = [reference(path) for path in images]
        payload["images"] = [item for item, _ in refs]
        if mask:
            payload["mask"], _ = reference(mask, refs[0][1])
        return API + "edits", payload
    if mask:
        raise ValueError("使用蒙版时必须提供参考图")
    return API + "generations", payload


def read_http(req, limit, stage):
    try:
        with build_opener(NoRedirect()).open(req, timeout=480) as response:
            result = response.read(limit + 1)
    except HTTPError as exc:
        # A proxy may echo the request including signed links or credentials.
        with exc:
            status = exc.code
            code = ""
            try:
                details = json.loads(exc.read(8192))
                error = details.get("error",details)
                if not isinstance(error, dict):
                    error = {}
                value = error.get("code") or error.get("type") or ""
                if re.fullmatch(r"[a-zA-Z0-9_]{1,40}", str(value)):
                    code = " " + str(value)
                message = str(error.get("message","")).lower()
                for term in ("permission", "forbidden", "balance", "quota", "group", "model",
                             "insufficient", "disabled", "invalid", "not supported", "unsupported",
                             "base64", "data uri", "image_url", "multipart", "content-type",
                             "余额", "分组", "模型", "权限", "禁用", "无权", "不支持", "风控"):
                    if term in message:
                        code += " " + term
            except (ValueError, TypeError, KeyError, AttributeError, OSError, HTTPException):
                pass
        raise ValueError(f"{stage}失败 HTTP {status}{code}") from None
    except (OSError, HTTPException, ValueError) as exc:
        kind = type(getattr(exc, "reason", exc)).__name__
        raise ValueError(f"{stage}连接失败或超时 ({kind})") from None
    if len(result) > limit:
        raise ValueError(f"{stage}响应过大")
    return result


def download(url):
    try:
        address = urlsplit(url)
        if (address.scheme != "https" or not address.hostname or address.username is not None
                or address.port not in (None, 443) or "\\" in url or not url.isprintable()):
            raise ValueError
        addresses = socket.getaddrinfo(address.hostname, 443, type=socket.SOCK_STREAM)
        if not addresses:
            raise ValueError
        for entry in addresses:
            ip = ipaddress.ip_address(entry[4][0])
            ip = getattr(ip, "ipv4_mapped", None) or ip
            if not ip.is_global or ip.is_multicast:
                raise ValueError
    except (OSError, ValueError, AttributeError, TypeError):
        raise ValueError("下载地址应为公共 HTTPS 地址") from None
    # No bearer token, cookies or redirect following on the storage host.
    return read_http(Request(url), MAX_BYTES, "图片下载")


def fetch(endpoint, payload):
    key = os.getenv("UUAPI_API_KEY", "").strip() or getpass.getpass("UUAPI: ").strip()
    if not key or not key.isascii() or not key.isprintable():
        raise ValueError("请设置 UUAPI_API_KEY 或输入有效密钥")
    if endpoint not in (API + "edits", API + "generations"):
        raise ValueError("无效的 UUAPI 路径")
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = Request(endpoint, data=body, headers={"Content-Type": "application/json",
                  "Accept": "application/json", "User-Agent": "PixelProject/1.0"})
    req.add_unredirected_header("Authorization", "Bearer " + key)
    try:
        response = read_http(req, 48 << 20, "UUAPI")
    except ValueError as exc:
        raise ValueError(str(exc).replace(key, "[redacted]")) from None
    try:
        item = json.loads(response)["data"][0]
        if item.get("b64_json"):
            return base64.b64decode(item["b64_json"], validate=True)
        url = item["url"]
    except (KeyError, IndexError, ValueError, AttributeError, TypeError):
        raise ValueError("响应中缺少有效的 data[0].b64_json 或 data[0].url") from None
    return download(url)


def run(prompt_file, image, out, mask=None, size="1024x1024", model=MODEL,
        response_format="b64_json", dry_run=False):
    out = Path(out)
    if out.suffix.lower() != ".png":
        raise ValueError("请指定 .png 输出路径")
    if out.exists() or out.is_symlink():
        raise FileExistsError(f"请更换输出路径，已存在 {out}")
    prompt = Path(prompt_file).read_text(encoding="utf-8-sig")
    endpoint, payload = prepare(prompt, image, mask, model, size, response_format)
    if dry_run:
        print(f"{endpoint}  model={model}  size={size}  images={len(image)}  mask={bool(mask)}")
        return
    out.parent.mkdir(parents=True, exist_ok=True)
    raw = fetch(endpoint, payload)
    fmt, (width, height), _ = inspect_image(raw)
    if fmt != "PNG":
        # Preserve the paid original without converting or mislabelling its format.
        out = out.with_suffix("." + fmt.lower())
    with out.open("xb") as f:
        f.write(raw)
    print(f"{out}  {fmt}  {width}x{height}")
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--prompt-file", type=Path, required=True)
    parser.add_argument("--image", action="append", type=Path, default=[])
    parser.add_argument("--mask", type=Path)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--model", default=MODEL)
    parser.add_argument("--size", default="1024x1024")
    parser.add_argument("--format", dest="response_format", choices=["b64_json", "url"], default="b64_json")
    parser.add_argument("--dry-run", action="store_true")
    try:
        run(**vars(parser.parse_args()))
    except (ValueError, OSError, EOFError) as exc:
        print(f"{exc}。未自动重试。", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
