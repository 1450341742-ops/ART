import unittest
from unittest.mock import patch
from urllib.error import URLError

import video_generation as video


ID = "d2e3d1f4-1b3c-4b5c-8d46-1c1d7ee86892"


class VideoGenerationTests(unittest.TestCase):
    @patch.object(video, "api_request", return_value={"id": ID})
    def test_submits_one_fixed_cost_job(self, request):
        self.assertEqual(video.create_video(b"\xff\xd8\xfftest", "缓慢旋转", "960:960", "key"), ID)
        path, key, payload = request.call_args.args
        self.assertEqual((path, key), ("/v1/image_to_video", "key"))
        self.assertEqual(payload["duration"], 5)
        self.assertEqual(payload["model"], "gen4_turbo")
        self.assertTrue(payload["promptImage"].startswith("data:image/jpeg;base64,"))
        request.assert_called_once()

    @patch.object(video, "build_opener")
    def test_indeterminate_submission_is_never_retried(self, opener):
        opener.return_value.open.side_effect = URLError("timeout")
        with self.assertRaisesRegex(video.VideoError, "提交结果未确认"):
            video.create_video(b"\xff\xd8\xfftest", "move", "960:960", "key")
        opener.return_value.open.assert_called_once()

    @patch.object(video, "build_opener")
    def test_rejects_untrusted_download_and_invalid_task_id(self, opener):
        with self.assertRaises(video.VideoError):
            video.fetch_video({"status": "SUCCEEDED", "output": ["https://127.0.0.1/example.mp4"]})
        with self.assertRaises(video.VideoError):
            video.fetch_task("../../other", "key")
        opener.assert_not_called()

    @patch.object(video, "build_opener")
    def test_reads_video_without_forwarding_credentials(self, opener):
        mp4 = b"\x00\x00\x00\x18ftypmp42"
        opener.return_value.open.return_value.__enter__.return_value.read.return_value = mp4
        result = video.fetch_video({
            "status": "SUCCEEDED",
            "output": ["https://dnznrvs05pmza.cloudfront.net/output.mp4?signature=sample"],
        })
        self.assertEqual(result, mp4)
        request = opener.return_value.open.call_args.args[0]
        self.assertNotIn("Authorization", request.headers)


if __name__ == "__main__":
    unittest.main()
