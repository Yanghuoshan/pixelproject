import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import importlib.util


class CogViewTests(unittest.TestCase):
    def setUp(self):
        self.assertIsNotNone(importlib.util.find_spec('cogview'), '缺少 CogView 工具')
        import cogview
        self.tool = cogview
        directory = tempfile.TemporaryDirectory(); self.addCleanup(directory.cleanup)
        self.out = Path(directory.name) / 'jacket.png'

    def test_auth_only_for_generation_and_real_png(self):
        data = io.BytesIO(); Image.new('RGB', (11, 9)).save(data, 'JPEG'); data.seek(0)
        with patch.dict('os.environ', BIG_MODEL_APIKEY='fake-key'), patch.object(self.tool, 'open_request', side_effect=[io.BytesIO(b'{"data":[{"url":"https://cdn.example/test"}]}'), data]) as http:
            self.tool.generate('短夹克', self.out)
            generation, download = [c.args[0] for c in http.call_args_list]
            self.assertEqual(generation.full_url, 'https://open.bigmodel.cn/api/paas/v4/images/generations')
            self.assertEqual(generation.get_header('Authorization'), 'Bearer fake-key')
            self.assertEqual(json.loads(generation.data), {'model':'cogview-3-flash', 'prompt':'短夹克', 'size':'1024x1024'})
            self.assertIsNone(download.get_header('Authorization'))
        with Image.open(self.out) as image: self.assertEqual((image.format,image.size), ('PNG',(11,9)))

    def test_local_errors_do_not_submit(self):
        with patch.object(self.tool, 'open_request') as http, patch.dict('os.environ', BIG_MODEL_APIKEY=''):
            with self.assertRaisesRegex(ValueError, 'BIG_MODEL_APIKEY'): self.tool.generate('x', self.out)
            with patch.dict('os.environ', BIG_MODEL_APIKEY='test'):
                for prompt, size in [('  ','1024x1024'), ('x','999x1010'), ('x','2048x2048')]:
                    with self.assertRaises(ValueError): self.tool.generate(prompt, self.out, size)
                self.out.write_bytes(b'keep')
                with self.assertRaises(FileExistsError): self.tool.generate('x', self.out)
                self.assertEqual(self.out.read_bytes(), b'keep')
            http.assert_not_called()

    def test_service_error_and_corrupt_download(self):
        err = HTTPError('https://example.invalid', 403, 'forbidden', {}, io.BytesIO(b'{"error":{"code":"1113","message":"no access"}}'))
        with patch.dict('os.environ', BIG_MODEL_APIKEY='test'), patch.object(self.tool, 'open_request', side_effect=err) as http:
            with self.assertRaisesRegex(ValueError, '403.*1113'): self.tool.generate('x', self.out)
            self.assertEqual(http.call_count, 1)
        with patch.dict('os.environ', BIG_MODEL_APIKEY='test'), patch.object(self.tool, 'open_request', side_effect=[io.BytesIO(b'{"data":[{"url":"https://cdn.example/x"}]}'),io.BytesIO(b'not image')]):
            with self.assertRaisesRegex(ValueError, '图片'): self.tool.generate('x',self.out)
        self.assertFalse(self.out.exists())


if __name__ == '__main__': unittest.main()
