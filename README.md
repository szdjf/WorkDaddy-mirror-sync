# WorkDaddy Mirror Sync（个人修改版）

> **原作者：[babygoton](https://github.com/babygoton)** · 原项目：[babygoton/WorkDaddy](https://github.com/babygoton/WorkDaddy)
>
> 本仓库是在 **WorkDaddy 1.2.23** 基础上做的个人修改（非官方版本），仅改动 `scripts/daemon.js` 与 `scripts/lib.js` 两个文件，其余源码原样保留。所有 WorkDaddy 原有功能的版权归原作者所有，请优先支持原项目。

WorkBuddy 多账号切换时，原版只把源账号的会话**复制**到目标账号，从不删除，导致两边会话越积越多、永远对不齐。本修改版新增「**严格镜像同步**」：切换账号后，以刚离开的账号为准，目标账号缺的补齐、多的删除，两边会话列表保持一致。

## 修改内容（相对官方 1.2.23）

### 1. 严格镜像对齐（核心新增）

- 账号切换触发同步时，先按原有逻辑补齐 source → target 的会话副本，再执行镜像清理：target 中「不属于 source 血缘」的会话被安全删除（消息文件 + 数据库记录）。
- 血缘判断依据 `meta.json` 的 `sessionIndex` / `lineage.members` / `copies` 映射，外加 `cwd + title + custom_title` 精确匹配的崩溃恢复孪生行，不按标题模糊匹配，避免误删同名会话。
- 删除复用官方 `/api/sessions/delete` 的安全原语（`deleteSessionFiles` → `recordSessionDeletion` → 删除 DB 记录），不裸写 DELETE / rm。
- 日志前缀 `[sessions-mirror]`，逐条记录删除明细；job 上新增 `mirrorPlanned` / `mirrorDeleted` / `mirrorFailed` 计数。
- 仅当 `mirrorMode` 开启**且源账号 `allSessions=true`** 时才允许镜像删除，部分规则集绝不触发删除。
- 只在账号切换（或手动调用对齐接口）时触发，无任何后台定时任务。

### 2. 定时任务会话纳入同步

- 原版复制与删除都写死排除 `is_background_automation=1` 的会话；镜像模式下它们与普通会话一样参与双向对齐。
- **永久豁免清单** `autoCopy.mirrorExemptSessions`：启用镜像前两个账号已有的定时任务会话保持账号私有，不复制、不删除；之后新建的会话正常对齐。

### 3. 删除双向传导

- 镜像模式下，source 仍存在某 lineage 的会话时，清除 target 在该 lineage 的 `excludedUids` 排除标记，保证「source 有则 target 必有」。
- 在任意一边删除会话（包括 WorkBuddy 官方界面里的软删除），切到另一边时自动对齐删除。**注意：target 侧单独删除的会话，下次从 source 切回来会被补回；要永久移除请在两边都删除。**

### 4. 空壳会话容错

- 「双方会话消息文件均缺失，未同步」由失败改为 benign skip 并清理脏标记，一条空壳不再把同步任务标成 failed。

### 5. 硬保护（命中即跳过，绝不删除）

- 当前 UI 打开的会话（`job.openSessionTargetId` 等）；
- 有会话正在运行时，整次镜像清理跳过，留待下次切换；
- `transport='cloud'` 或 `conversation_origin IN ('teams','workbuddy-mp')` 的云端会话（同样不参与复制）；
- 豁免清单内的历史定时任务会话。

### 6. 新增接口

| 接口 | 说明 |
|---|---|
| `POST /api/sessions/auto-copy-mirror` | `{ enabled: boolean }`，持久化开关 `autoCopy.mirrorMode`，默认关闭 |
| `GET /api/sessions/auto-copy-mirror/preview?source=<uid>&target=<uid>` | 只读预览，返回 `toCopy` / `toDelete` 清单，不改动数据 |
| `POST /api/sessions/auto-copy-mirror/align` | `{ source, target }`，不切换账号直接执行一次性镜像对齐 |

## 与官方版的差异文件

- `scripts/daemon.js`：镜像清理函数、job 计数、3 个新接口、同步范围调整、benign skip。
- `scripts/lib.js`：`setAutoCopyMirrorMode` / `getAutoCopyMirrorMode` / `getAutoCopyMirrorExemptSessions` / `addAutoCopyMirrorExemptSessions` / `clearAutoCopyTargetExclusion`，`readAutoCopyConfig` 导出及 `mirrorMode`、`mirrorExemptSessions` 字段。

## 仓库说明

- 仅包含源码脚本；`scripts/runtime/`（内置 Node）、`scripts/node_modules/` 与安装包未上传，运行请基于官方 1.2.23 安装后替换上述两个文件，并先备份原文件与 `workbuddy.db`、`meta.json`。
- 本仓库为个人自用修改，问题与原项目无关，请勿到原作者 Issues 反馈本修改版的问题。
