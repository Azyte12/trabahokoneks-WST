const fs = require('node:fs');

module.exports = ({ config }) => {
  const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
  const firebase = process.env.GOOGLE_SERVICES_JSON;
  if (projectId && !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(projectId)) throw new Error('Use the public UUID from your Expo/EAS project.');
  if (firebase && !fs.existsSync(firebase)) throw new Error('The private Android Firebase configuration file does not exist.');
  return { ...config,
    extra: { ...config.extra, ...(projectId ? { eas: { ...config.extra?.eas, projectId } } : {}) },
    android: { ...config.android, ...(firebase ? { googleServicesFile: firebase } : {}) },
  };
};
