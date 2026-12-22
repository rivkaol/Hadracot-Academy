// Separate Apps Script project for sign-in codes (not the Sheet webhook, which may log what it receives).
// NOT deployed yet: needs Rivka's approval. Script property SECRET must equal LOGIN_MAIL_SECRET in Vercel.
// Never log e.postData, the address or the code.
function doPost(e) {
  var d = JSON.parse(e.postData.contents);
  var secret = PropertiesService.getScriptProperties().getProperty('SECRET');
  if (!secret || d.secret !== secret) return out({ ok: false });
  if (!/^\d{6}$/.test(d.code) || MailApp.getRemainingDailyQuota() < 1) return out({ ok: false });
  MailApp.sendEmail({
    to: d.to, name: 'רבקה הולצברג', subject: 'הקוד שלך לכניסה למועדון',
    body: 'היי ' + (d.name || '') + ',\n\nהקוד שלך לכניסה: ' + d.code + '\n\nהוא תקף ל-' + d.minutes +
      ' דקות. אם לא ביקשת קוד, אפשר להתעלם מהמייל.\n\nרבקה'
  });
  return out({ ok: true });
}
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
