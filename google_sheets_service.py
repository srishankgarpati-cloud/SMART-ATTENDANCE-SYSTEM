import os
import requests

DEFAULT_APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbx78SiBEVQhQBquDSL3J_zVcT1LJ-iSIQgeCN1uGy4t1ogON68UVoMZHVeP3Gd_nUDX/exec'


def _post(action, payload=None):
    url = os.environ.get('GOOGLE_SHEETS_WEBAPP_URL', DEFAULT_APPS_SCRIPT_URL)
    if not url:
        return None

    try:
        response = requests.post(url, json={'action': action, **(payload or {})}, timeout=30)
        response.raise_for_status()
        return response.json()
    except Exception:
        return None


def get_students():
    result = _post('get_students')
    if isinstance(result, dict) and isinstance(result.get('data'), list):
        return result['data']
    return []


def get_attendance():
    result = _post('get_attendance')
    if isinstance(result, dict) and isinstance(result.get('data'), list):
        return result['data']
    return []


def add_student(payload):
    result = _post('student_register', payload)
    return result if isinstance(result, dict) else {'ok': True}


def add_attendance(payload):
    result = _post('attendance_mark', payload)
    return result if isinstance(result, dict) else {'ok': True}


def delete_student(roll_number):
    result = _post('delete_student', {'roll_number': roll_number})
    return isinstance(result, dict) and result.get('ok', False)


def sheet_available():
    return bool(os.environ.get('GOOGLE_SHEETS_WEBAPP_URL') or DEFAULT_APPS_SCRIPT_URL)
