'use strict';

const fs = require('fs');
const path = require('path');

// Update origins differ from the billing/API host (CN uses codebuddy.cn there).
const UPDATE_ORIGINS = Object.freeze({
  'workbuddy-cn': 'https://www.workbuddy.cn',
  'workbuddy-ai': 'https://www.workbuddy.ai',
});

function getWorkBuddyLaunchEnv(profile, dataDir, platform = process.platform, env = process.env) {
  const childEnv = { ...env };
  if (platform !== 'win32' || profile.customTarget || !Object.hasOwn(UPDATE_ORIGINS, profile.id)) return childEnv;
  if (!profile.dataRoot || !path.isAbsolute(profile.dataRoot) || !dataDir || !path.isAbsolute(dataDir)) {
    throw new Error('无法隔离 WorkBuddy 更新：客户端或 WorkDaddy 数据目录不是绝对路径');
  }

  // #424: the official Windows updater restores cached Setup.exe files before
  // checking its feed. Pinning the URL alone cannot exclude a sibling installer.
  // A stable profile-specific TEMP isolates the cache without deleting any files.
  // Use DATA_DIR rather than inherited TEMP so child restarts cannot nest paths.
  const tempDir = path.join(dataDir, 'client-tmp', profile.id);
  try {
    fs.mkdirSync(tempDir, { recursive: true, mode: 0o700 });
  } catch (error) {
    throw new Error('无法创建 WorkBuddy 独立临时目录，请检查 WorkDaddy 数据目录的写入权限', { cause: error });
  }
  const overrides = {
    WORKBUDDY_UPDATE_URL: UPDATE_ORIGINS[profile.id],
    WORKBUDDY_CONFIG_DIR: profile.dataRoot,
    CODEBUDDY_CONFIG_DIR: profile.dataRoot,
    WORKBUDDY_DATA_FOLDER_NAME: path.basename(profile.dataRoot),
    // WorkBuddy 5.14+ strips --remote-debugging-port (and other debug launch
    // switches) unless its office-devtools gate is enabled. That gate opens
    // when the runtime is non-packaged and perf profiling is on, so keep
    // these set for every WorkDaddy-launched client to preserve CDP.
    WORKBUDDY_PERF_PROFILING: '1',
    // 5.14.2 起官方在启动时调用 syncWorkbuddyPackagedRuntimeEnv，按安装目录
    // 强制把 WORKBUDDY_IS_PACKAGED 写回 '1'，上面的 perf 通道因此失效。
    // isDevToolsEnabled() 是唯一的另一扇门：NODE_ENV=development 时直接放行
    // 调试开关，同时允许 WORKBUDDY_REMOTE_DEBUGGING_PORT 注入 CDP 端口。
    NODE_ENV: 'development',
    TEMP: tempDir,
    TMP: tempDir,
  };
  // Windows keys are case-insensitive. Remove aliases before adding canonical
  // names; Node otherwise passes only the first case variant to the child.
  // WORKBUDDY_IS_PACKAGED would force the packaged-runtime branch and close
  // the devtools gate, so always drop it from the child environment.
  for (const key of Object.keys(childEnv)) {
    const upper = key.toUpperCase();
    if (Object.hasOwn(overrides, upper) || upper === 'WORKBUDDY_IS_PACKAGED') delete childEnv[key];
  }
  return Object.assign(childEnv, overrides);
}

module.exports = { getWorkBuddyLaunchEnv };
