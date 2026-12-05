import os
import tempfile

# Must run before importing app.config / app.main.
_TEST_DIR = tempfile.mkdtemp(prefix="zhihu-s3-test-")
os.environ["APP_DB_PATH"] = os.path.join(_TEST_DIR, "app.db")
os.environ["APP_BASE_URL"] = "http://testserver"
os.environ["ZHIHU_OAUTH_APP_ID"] = ""
os.environ["ZHIHU_OAUTH_APP_KEY"] = ""
os.environ["AGENT_MODE"] = "offline"
os.environ["AGENT_TRACE"] = "0"
