const fs = require('node:fs');
const path = require('node:path');

module.exports = async function checkSettings({ command, evaluate, text, until, navigate, temp, pass, press, fill, signIn, noOverflow, password, mobileNetwork, photoFile, legacyLabel }) {
  const changedPassword = password + '-changed';
  const account = async () => { await navigate('/account'); await text('Account details'); };
  const logout = async () => { if (await evaluate(`Boolean(document.querySelector('[aria-label="Back to workspace"]'))`)) await press('Back to workspace'); await account(); await press('Sign out'); await text('Welcome back'); };
  const uploadPicture = async () => {
    await press('Manage profile picture'); await text('Profile picture'); await command('Page.setInterceptFileChooserDialog', { enabled: true }); mobileNetwork.fileChooserNode = null;
    await press('Choose picture'); await until(() => !!mobileNetwork.fileChooserNode, 'Picture chooser did not open');
    await command('DOM.setFileInputFiles', { backendNodeId: mobileNetwork.fileChooserNode, files: [photoFile] }); await text('avatar.png'); await press('Upload profile picture'); await text('Profile picture updated.');
    await until(() => evaluate(`Array.from(document.querySelectorAll('img')).some(img=>img.src.startsWith('data:image/png;base64,')&&img.complete)`), 'Private picture was not rendered');
    await noOverflow(); await press('Close');
  };
  const shot = async name => { await new Promise(resolve => setTimeout(resolve, 500)); const result = await command('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(temp, name), Buffer.from(result.data, 'base64')); };
  await navigate('/'); await text('Welcome back'); await signIn('client'); await account();
  await press('Edit account details'); await fill('Full name', 'Updated Mobile Client'); await fill('Mobile number', '09171234567'); await press('Save account details'); await text('Account details updated.'); await text('Updated Mobile Client');
  await uploadPicture(); await press('Manage profile picture'); await press('Remove picture'); await press('Keep picture'); await press('Remove picture'); await press('Confirm remove picture'); await text('Profile picture removed.');
  await until(() => evaluate(`!document.querySelector('[aria-label="Your profile picture"]')`), 'Removed picture remained visible'); await press('Close');
  await press('Manage service address'); await text('Default service address'); await fill('Street or address details', 'Test street near the barangay hall'); await fill('Barangay', 'Anilao');
  await press('Choose address on map'); await text('Choose service address'); await command('Browser.grantPermissions', { permissions: ['geolocation'], origin: 'http://localhost:8081' }); await command('Emulation.setGeolocationOverride', { latitude: 12.756, longitude: 121.501, accuracy: 10 });
  await press('Use my location'); await text('12.756000, 121.501000'); await press('Use this location'); await press('Save service address'); await text('Default service address saved.');
  await navigate('/'); await text('Saved service location'); await noOverflow(); await account(); await shot('mobile-account-settings.png');
  pass('Table-based account settings, private profile photo upload/removal, name/contact edits and saved map location used by discovery');

  await navigate('/requests'); await text('23 requests'); await press('Next'); await text('Page 2 of 3'); await press('Next'); await text('Page 3 of 3'); await press('View request #11'); await text('Historical mobile service 11'); await press('Report a booking issue'); await text('Report a booking issue');
  await press('Payment issue'); await fill('Report description', 'Please review this payment and the agreed service amount.');
  await evaluate(`(()=>{const b=document.querySelector('[aria-label="Submit support report"]');b.click();b.click();})()`); await text('Report submitted to Admins.'); await text('12 records');
  if (mobileNetwork.mutations.filter(item => item.path === '/api/mobile/v1/reports' && item.method === 'POST').length !== 1) throw new Error('Duplicate taps created multiple reports');
  if (await evaluate(`document.querySelectorAll('[aria-label^="Report "][aria-label$=" details"]').length`) !== 10) throw new Error('Support history must paginate to ten records');
  await press('Report 12 details'); await text('Please review this payment'); await text('Awaiting review'); await press('Close'); await press('Next'); await text('Page 2 of 2'); await press('Previous'); await text('Page 1 of 2'); await press('Back to workspace'); await account();
  await press('Change password'); await fill('Current password', password); await fill('New password', changedPassword); await fill('Confirm new password', 'does-not-match'); await press('Save new password'); await text('Your new passwords do not match.');
  await fill('Confirm new password', changedPassword); await press('Save new password'); await text('Password changed. Sign in with your new password.'); await text('Welcome back');
  await fill('Email', 'client@browser.example.test'); await fill('Password', password); await press('Sign in'); await text('Invalid email or password.');
  await signIn('client', changedPassword); await logout();
  pass('Participant-scoped support submission/history, duplicate-tap protection and password change with reauthentication');

  await signIn('mobile-worker-1'); await account(); await press('Edit account details'); await fill('Mobile number', '09175551234'); await press('Save account details'); await text('Account details updated.'); await text('Verified'); await uploadPicture();
  await press('Open calendar'); await text('Calendar');
  const month = await evaluate(`document.querySelector('[aria-label^="Select "]').getAttribute('aria-label').slice(7,14)`);
  await press('Select ' + month + '-15'); await text('12 records');
  if (await evaluate(`document.querySelectorAll('[aria-label^="Calendar request "]').length`) !== 10) throw new Error('Calendar appointment list must paginate to ten records');
  await press('Next'); await text('Page 2 of 2'); await press('Calendar request 23'); await text('Calendar appointment 12'); await press('Close'); await press('Previous');
  await press('Edit working hours'); await press('Add working interval'); await fill('Start time', '08:00'); await fill('End time', '17:00'); await press('Keep interval'); await press('Save working hours'); await text('Working hours saved. Existing bookings remain scheduled.');
  await press('Edit working hours'); await press('Add working interval'); await fill('Start time', '09:00'); await fill('End time', '18:00'); await press('Keep interval'); await text('do not overlap'); await press('Discard interval changes'); await press('Remove interval 1'); await press('Save working hours'); await text('Confirm this change?'); await press('Close');
  await press('Edit working hours'); await text('08:00–17:00'); await press('Close'); await noOverflow(); await shot('mobile-worker-calendar.png'); await press('Back to workspace');
  await press('Open reviews'); await text('Client reviews'); await text('11 records'); await press('Next'); await text('Page 2 of 2'); await press('Review 1 details'); await text('Review history 1'); await text('Updated Mobile Client'); await text('4/5'); await noOverflow(); await press('Close'); await press('Back to workspace');
  await press('Support and reports'); await text('0 records'); await text('No records found.'); await logout();
  pass('Worker photo/contact edits preserve verification, monthly calendar, ten-row appointments, guarded weekly hours and private review/report lists');

  await command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await command('Page.navigate', { url: 'http://localhost:3000/login' }); await text('Log in to manage your bookings'); await until(() => evaluate(`Boolean(localStorage.getItem('hanaply-appearance'))`), 'Web portal appearance did not load');
  await legacyLabel('Email address', 'admin@browser.example.test'); await legacyLabel('Password', password); await press('→  Log in'); await until(() => evaluate(`location.pathname==='/admin/dashboard'`), 'Web Admin login failed');
  await command('Page.navigate', { url: 'http://localhost:3000/admin/disputes' }); await text('Report #12'); await press('Review'); await legacyLabel('Report decision', 'Resolved'); await legacyLabel('Review notes', 'Reviewed the payment and service agreement with both parties.'); await press('Save report decision'); await text('Decision saved and reporter notified.');
  await command('Page.navigate', { url: 'http://localhost:8081/sign-in' }); await text('Welcome back'); await command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await signIn('client', changedPassword); await fill('Search workers or skills', 'Mobile Tradesperson 1');
  await until(() => evaluate(`Boolean(document.querySelector('[aria-label="Profile picture for Mobile Tradesperson 1"]'))`), 'Worker picture did not appear in Client discovery'); await account(); await press('Support and reports'); await text('12 records'); await press('Report 12 details'); await text('Reviewed the payment and service agreement with both parties.'); await text('Resolved'); await noOverflow(); await shot('mobile-report-resolved.png');
  pass('Real web Admin report resolution, Client-visible decision and Worker profile picture in Client discovery');
  console.log('Mobile settings/calendar/reviews/support acceptance passed. Screenshots: ' + temp);
};
