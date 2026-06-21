function doPost(e) {
  let payload = {};
  try {
    payload = typeof e.postData.contents === 'string' && e.postData.contents ? JSON.parse(e.postData.contents) : {};
  } catch (err) {
    payload = {};
  }

  const action = payload.action || 'default';
  const ss = SpreadsheetApp.openById('1HUpcxzlS_nhR189sX-vmQFqJxcANVoQZan4t6L-DuVY');

  if (action === 'get_students') {
    const sheet = ss.getSheetByName('Students');
    const rows = sheet.getDataRange().getValues();
    const headers = rows[0] || [];
    const data = rows.slice(1).map((row) => Object.fromEntries(headers.map((h, i) => [String(h).toLowerCase(), row[i]])));
    return ContentService.createTextOutput(JSON.stringify({ ok: true, data })).setMimeType(ContentService.MimeType.JSON);
  }

  if (action === 'get_attendance') {
    const sheet = ss.getSheetByName('Attendance');
    const rows = sheet.getDataRange().getValues();
    const headers = rows[0] || [];
    const data = rows.slice(1).map((row) => Object.fromEntries(headers.map((h, i) => [String(h).toLowerCase(), row[i]])));
    return ContentService.createTextOutput(JSON.stringify({ ok: true, data })).setMimeType(ContentService.MimeType.JSON);
  }

  if (action === 'student_register') {
    const sheet = ss.getSheetByName('Students');
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    const row = [
      payload.roll_number || '',
      payload.name || '',
      payload.department || '',
      payload.email || '',
      payload.mobile || '',
      payload.face_registered || false,
      payload.created_at || new Date().toISOString()
    ];
    if (headers.length >= 7) {
      sheet.appendRow(row);
    } else {
      sheet.appendRow(row.slice(0, headers.length));
    }
    return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
  }

  if (action === 'attendance_mark' || action === 'attendance_manual') {
    const sheet = ss.getSheetByName('Attendance');
    const row = [
      payload.student_id || '',
      payload.roll_number || '',
      payload.name || '',
      payload.department || '',
      payload.timestamp || new Date().toISOString(),
      payload.status || 'Present',
      payload.method || 'Manual Entry'
    ];
    sheet.appendRow(row);
    return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
  }

  if (action === 'delete_student') {
    const sheet = ss.getSheetByName('Students');
    const rows = sheet.getDataRange().getValues();
    const target = payload.roll_number;
    for (let i = rows.length - 1; i >= 1; i--) {
      if (String(rows[i][0]) === String(target)) {
        sheet.deleteRow(i + 1);
        break;
      }
    }
    return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
  }

  return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Unknown action' })).setMimeType(ContentService.MimeType.JSON);
}
