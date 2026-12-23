"""Offline UUAPI contract tests. No DNS, API keys or paid requests required."""

import base64
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import uu_images as uu


def png(size=(16, 12), mode="RGBA"):
    buf = io.BytesIO()
    Image.new(mode, size).save(buf, "PNG")
    return buf.getvalue()


def reply(**item):
    return io.BytesIO(json.dumps({"data": [item]}).encode("ascii"))


class UUImagesTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        folder = Path(directory.name)
        self.prompt = folder / "prompt.txt"
        self.prompt.write_text("角色样板", encoding="utf-8-sig")
        self.out = folder / "preview.png"
        self.ref = folder / "reference.png"
        self.ref.write_bytes(png())
        self.mask = folder / "mask.png"
        self.mask.write_bytes(png())
        self.b64 = base64.b64encode(png()).decode("ascii")
        env = patch.dict(os.environ, UUAPI_API_KEY="dummy-secret")
        env.start()
        self.addCleanup(env.stop)
        opener = patch.object(uu, "build_opener")
        self.request = opener.start().return_value.open
        self.addCleanup(opener.stop)
        dns = patch.object(uu.socket, "getaddrinfo", return_value=[(2, 1, 6, "", ("8.8.8.8", 443))])
        self.dns = dns.start()
        self.addCleanup(dns.stop)

    def test_local_edit_with_mask(self):
        self.request.return_value = reply(b64_json=self.b64)
        uu.run(self.prompt, [self.ref, self.ref], self.out, mask=self.mask, size="1536x1024")
        self.request.assert_called_once()
        req = self.request.call_args.args[0]
        self.assertEqual(req.full_url, "https://uuapi.net/v1/images/edits")
        self.assertEqual(req.get_method(), "POST")
        self.assertEqual(req.get_header("Authorization"), "Bearer dummy-secret")
        self.assertNotIn("Authorization", req.headers)
        ref = {"image_url": "data:image/png;base64," + self.b64}
        self.assertEqual(json.loads(req.data), dict(
            prompt="角色样板", size="1536x1024", response_format="b64_json",
            model="gpt-image-2.6-sunburst", mask=ref, images=[ref, ref]))
        self.assertEqual(self.out.read_bytes(), png())
        self.dns.assert_not_called()

    def test_generation_download_excludes_key(self):
        url = "https://files.example/sprite.png?sig=example"
        self.request.side_effect = [reply(url=url), io.BytesIO(png())]
        uu.run(self.prompt, [], self.out, response_format="url")
        generate, download = [call.args[0] for call in self.request.call_args_list]
        self.assertEqual(generate.full_url, "https://uuapi.net/v1/images/generations")
        self.assertNotIn("images", json.loads(generate.data))
        self.assertEqual(download.full_url, url)
        self.assertEqual(download.get_method(), "GET")
        self.assertIsNone(download.get_header("Authorization"))
        self.assertEqual(self.out.read_bytes(), png())

    def test_local_validation(self):
        with patch.object(uu.getpass, "getpass") as getpass:
            uu.run(self.prompt, [self.ref], self.out, dry_run=True)
            getpass.assert_not_called()
        self.assertFalse(self.out.exists())
        with self.assertRaises(ValueError):
            uu.run(self.prompt, [], self.out, mask=self.mask)
        for raw in [b"bad file", png((7, 3)), png(mode="RGB")]:
            self.mask.write_bytes(raw)
            with self.assertRaises(ValueError):
                uu.run(self.prompt, [self.ref], self.out, mask=self.mask)
        self.out.write_bytes(b"existing")
        with self.assertRaises(FileExistsError):
            uu.run(self.prompt, [], self.out)
        self.assertEqual(self.out.read_bytes(), b"existing")
        self.request.assert_not_called()

    def test_reject_bad_url_and_private_resolutions(self):
        for url in ["http://example.com/", "https://user@example.com", "https://files.example:22/"]:
            with self.assertRaises(ValueError):
                uu.download(url)
        self.dns.assert_not_called()
        for private in ["127.0.0.1", "169.254.169.254", "10.0.0.1", "::1", "::ffff:127.0.0.1"]:
            self.dns.return_value = [(2, 1, 6, "", (ip, 443)) for ip in ["8.8.8.8", private]]
            with self.assertRaises(ValueError):
                uu.download("https://files.example/")
        self.request.assert_not_called()
        self.assertIsNone(uu.NoRedirect().redirect_request(None, None, 307, "", {}, "https://other.example/"))

    def test_error_never_resubmits(self):
        failure = HTTPError(uu.API, 403, "never echo this", {}, io.BytesIO(
            b'{"error":{"code":"denied","message":"dummy-secret"}}'))
        for response in [failure, TimeoutError("dummy-secret"), reply(), reply(b64_json="???"),
                         reply(b64_json="YWJj"), io.BytesIO(b"<html>dummy-secret")]:
            self.request.reset_mock()
            self.request.side_effect = [response]
            with self.assertRaises(ValueError) as err:
                uu.run(self.prompt, [self.ref], self.out)
            if response is failure:
                self.assertIn("403 denied", str(err.exception))
            self.assertNotIn("dummy-secret", str(err.exception))
            self.assertFalse(self.out.exists())
            self.request.assert_called_once()


if __name__ == "__main__":
    unittest.main()
