import argparse
import io
import json
import os
import re
import sys
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from PIL import Image, UnidentifiedImageError

ENDPOINT = 'https://open.bigmodel.cn/api/paas/v4/images/generations'
MODEL = 'cogview-3-flash'


class SafeRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if req.get_method() != 'GET' or urlsplit(newurl).scheme != 'https':
            raise ValueError('拒绝重定向生成请求或降级图片下载连接')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def open_request(req):
    return build_opener(SafeRedirect()).open(req, timeout=120)


def read_response(req, limit, stage):
    try:
        with open_request(req) as response:
            data = response.read(limit + 1)
    except HTTPError as exc:
        with exc:
            try:
                error = json.loads(exc.read(8192)).get('error', {}) if stage == '生成' else {}
            except (ValueError, AttributeError):
                error = {}
            code = error.get('code', '') if isinstance(error, dict) else ''
            message = error.get('message', '') if isinstance(error, dict) else ''
            detail = f'{code} {message}'.strip()
            raise ValueError(f'{stage}失败：HTTP {exc.code} {detail}'.strip()) from None
    except (URLError, TimeoutError, ConnectionError):
        raise ValueError(f'{stage}连接失败或超时；未自动重新提交生成请求') from None
    if len(data) > limit:
        raise ValueError(f'{stage}响应超出大小限制')
    return data


def generate(prompt, output, size='1024x1024'):
    key = os.environ.get('BIG_MODEL_APIKEY', '').strip()
    if not key:
        raise ValueError('未设置 BIG_MODEL_APIKEY')
    prompt = prompt.strip()
    if not prompt:
        raise ValueError('提示词不能为空')
    match = re.fullmatch(r'([0-9]{3,4})x([0-9]{3,4})', size)
    w, h = map(int, match.groups()) if match else (0, 0)
    if not (512 <= w <= 2048 and 512 <= h <= 2048 and w % 16 == h % 16 == 0 and w*h <= 2097152):
        raise ValueError('尺寸应为宽x高，各为 512–2048 内 16 的倍数，总像素不超过 2097152')
    output = Path(output)
    if output.suffix.lower() != '.png':
        raise ValueError('输出文件必须使用 .png 后缀')
    if output.exists() or output.is_symlink():
        raise FileExistsError(f'输出已存在：{output}；请换一个文件名')
    output.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(dict(model=MODEL, prompt=prompt, size=size), ensure_ascii=False).encode()
    req = Request(ENDPOINT, data=payload, headers={'Content-Type':'application/json'}, method='POST')
    req.add_unredirected_header('Authorization', f'Bearer {key}')
    response = json.loads(read_response(req, 1 << 20, '生成'))
    try:
        url = response['data'][0]['url']
        address = urlsplit(url)
        if address.scheme != 'https' or not address.hostname or address.username or address.password:
            raise ValueError
    except (KeyError, IndexError, TypeError, ValueError, AttributeError):
        raise ValueError('生成接口未返回有效的 HTTPS 图片地址') from None
    raw = read_response(Request(url), 32 << 20, '图片下载')
    try:
        with Image.open(io.BytesIO(raw)) as source:
            if source.width * source.height > 16_777_216:
                raise ValueError('返回的图片尺寸异常')
            image = source.convert('RGBA' if source.has_transparency_data else 'RGB')
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise ValueError('下载结果不是可读取的图片') from exc
    tmp = None
    try:
        with NamedTemporaryFile(dir=output.parent, prefix='.cogview-', delete=False) as f:
            tmp = Path(f.name)
            image.save(f, format='PNG')
        os.link(tmp, output)
    finally:
        if tmp is not None:
            tmp.unlink(missing_ok=True)
    return output


def main():
    parser = argparse.ArgumentParser(description='使用智谱 CogView-3-Flash 文生图，读取 BIG_MODEL_APIKEY，保存为本地 PNG。')
    parser.add_argument('prompt', help='图像提示词')
    parser.add_argument('-o', '--output', required=True, type=Path, help='新的 .png 输出路径，不覆盖已有文件')
    parser.add_argument('--size', default='1024x1024', help='宽x高，默认 1024x1024')
    args = parser.parse_args()
    try:
        path = generate(args.prompt, args.output, args.size)
    except (ValueError, OSError) as exc:
        message = str(exc)
        key = os.environ.get('BIG_MODEL_APIKEY', '').strip()
        print(message.replace(key, '[已隐藏]') if key else message, file=sys.stderr)
        return 1
    print(path.resolve()); return 0


if __name__ == '__main__':
    raise SystemExit(main())
