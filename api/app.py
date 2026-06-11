import os
import importlib.util
from werkzeug.middleware.proxy_fix import ProxyFix

# Load the original Flask app defined in app.py (one level up)
orig_path = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'app.py')
spec = importlib.util.spec_from_file_location('orig_app', orig_path)
orig = importlib.util.module_from_spec(spec)
spec.loader.exec_module(orig)

# Grab the Flask app instance from the original module
app = orig.app

# Adjust static and template folders to point to the public directory
project_root = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
app.static_folder = os.path.join(project_root, 'public', 'static')
app.template_folder = os.path.join(project_root, 'public', 'templates')

# Ensure the app works behind Vercel's proxy
app.wsgi_app = ProxyFix(app.wsgi_app)

def handler(request, context):
    """Vercel entry point – forwards the request to Flask and returns the response dict."""
    # Flask can handle the request via its internal WSGI machinery
    resp = app.full_dispatch_request()
    return {
        "statusCode": resp.status_code,
        "headers": dict(resp.headers),
        "body": resp.get_data(as_text=True),
    }
