# 梦幻炸金花

线下聚会用的手机竖屏 H5 喝酒游戏：每人 1 张手牌 + 1 张明底牌 + 1 张幻想牌，一圈无人换牌就开牌，按牌型决定谁喝多少。基于 `prototype/` 原型与 `技术选型.md`、`梦幻炸金花规则.md` 实现。

## 技术栈

- 前端：Vue 3 + Vite，手写卡片与按钮，不引 UI 库
- 服务端：Node.js + Express + Socket.IO，单进程内存态房间
- 规则引擎：服务端 TypeScript 纯函数（`server/engine/*`），前端不推算、不提示
- 测试：Vitest 覆盖幻想牌、牌型比较与结算

## 目录

```text
client/            前端（Vue 3）
  src/components/  进房 / 房间 / 牌桌 / 结算 + 观牌台 / 搓牌台 / 开牌演出
  src/store.ts     Socket 连接与全局状态（服务端状态驱动）
  src/style.css    手写样式（移植自原型）
server/
  index.ts         Express + Socket.IO
  rooms.ts         房间与对局编排
  engine/          deck / hand / score 纯函数
tests/             规则引擎单测
prototype/         交互原型（参考用）
```

## 运行

开发（前端 5173 热更新，自动代理 Socket 到 3000）：

```bash
pnpm install
pnpm serve
```

生产（构建后单进程同时托管静态页和 Socket）：

```bash
pnpm install
pnpm build
HOST=0.0.0.0 PORT=3000 pnpm start
```

手机和电脑不用连同一 WiFi，浏览器打开服务地址（部署域名，或本机自测的 `http://<服务器地址>:3000`），建房、扫码加入、发牌。

依赖里的 `better-sqlite3` 是原生模块，Node 20 / 22 都能跑（`.nvmrc` 默认 22）。二进制跟 Node ABI 绑定，切换 Node 版本后 `pnpm serve` / `start` / `test` 会先自动重编一次（用 Xcode 命令行工具，约 30-60 秒），之后再启动是秒开。

连不上时检查：服务是否在运行、地址和端口是否可达、防火墙或反向代理是否放行（局域网直连测试时再看是否同网段、关掉 VPN）。

## 后台看板

手机或电脑浏览器打开 `<服务地址>/admin`，先登录，之后每 3 秒自动刷新，可以看到全部房间的上帝视角（每个玩家的手牌、最优牌型、换牌记录）、累计酒量与历史对局，并能关闭房间。加 `?r=房间号` 会自动展开该房间（如 `/admin?r=1234`）。后台只读快照不占玩家座位，不会把同浏览器的玩家顶下线。

账号密码和每局结算结果存在内置 SQLite 单文件 `data/admin.db`（已加进 `.gitignore`，不进代码库；可用 `ADMIN_DB_PATH` 改路径）。首次启动若库为空，用默认账号密码 `admin` / `admin` 播种，之后只认库里的账号密码。想改默认账号密码，启动时带环境变量：

```bash
ADMIN_USER=你的账号 ADMIN_PASSWORD=你的强密码 HOST=0.0.0.0 PORT=3000 pnpm start
```

开发模式同样用 `ADMIN_USER=... ADMIN_PASSWORD=... pnpm serve`。**库里已有账号时环境变量不再生效**。日常改密码直接在后台看板点「改密」，输入旧密码和新密码（4-64 位）即可，成功后会自动退出，需用新密码重新登录；只有在忘记密码、想连账号一起换时才删掉 `data/admin.db` 用环境变量重建（这会清掉历史）。

安全细节：库里只存 scrypt 随机盐哈希，不存明文，账号和密码都走时序安全比对；登录态存在 HttpOnly + SameSite=Strict cookie 里，12 小时有效，点「退出」立即失效；同一 IP 连续失败 5 次会锁 10 分钟。

对局历史按「房间号 + 局号」唯一落库，服务重启或房间关闭后仍在后台「历史归档」里可见，累计杯数不会丢。

鉴权只防随手打开，明文 HTTP 下密码仍可能被抓包；该入口直接暴露所有人的手牌，只给可信的人用，地址不要外传。要彻底防抓包需上 HTTPS（反向代理或证书），本项目自身没有内置。

## 规则要点

- 牌型：豹子 > 同花顺 > 同花 > 顺子 > 对子；无散牌，无 235 吃豹子。
- 幻想牌由服务端按「当前手牌 + 底牌能凑出的最优牌型」生成，开牌时才下发。
- 平局先比手牌点数，再比手牌最大牌花色：黑桃 > 红桃 > 梅花 > 方块。
- 过免费；换手牌即时喝 1×基数，新牌像发牌一样落到手牌位、牌面朝下，看不着由玩家自己点开；换底牌即时喝 2×基数。换完仍由当前玩家说话直到「过」。
- 连续一圈全过且无人换牌即开牌；换牌会重置本圈进度。
- 结算：倍数由「最小几人喝」决定，默认只有最小 1 人喝 6×基数；可设最小 2 人（6×/5×）或 3 人（6×/5×/4×）。每出现一个豹子 +2×基数、一个同花顺 +1×基数，只叠加给喝酒的人。换牌罚酒已即时结清，不重复计入。
- 发牌者：首局房主，之后每局由上一局最小的玩家发牌；均从其顺时针下家开始。座位按顺时针标有序号。
- 换座：仅大厅（未发牌时）可换，结算回大厅后也能调整；房主直接交换，其他人申请后由房主同意/拒绝。

## Socket 事件

| 事件 | 方向 | 载荷 |
| --- | --- | --- |
| `room:create` | C→S | `{ name }` |
| `room:join` | C→S | `{ roomId, name }` |
| `room:resume` | C→S | `{ roomId, playerId }` |
| `room:leave` | C→S | `{}`（退出座位，房主/发牌人顺延） |
| `room:bot` | C→S | `{}`（房主在大厅加一个机器人） |
| `room:kick` | C→S | `{ targetId? }`（房主移出某人；不带 `targetId` 是减一个机器人） |
| `room:profile` | C→S | `{ name?, bubble? }`（改昵称 / 气泡样式，随后广播给整桌） |
| `room:config` | C→S | `{ base, multipliers }`（房主，仅开局前） |
| `room:seatRequest` | C→S | `{ targetId }`（仅大厅：房主直接换座，其他人提交申请） |
| `room:seatResolve` | C→S | `{ approve }`（房主同意/拒绝换座申请） |
| `game:start` | C→S | `{}` |
| `game:action` | C→S | `{ type: 'pass' \| 'swapHand' \| 'swapHandAccept' \| 'swapCommunity' }` |
| `game:next` | C→S | `{}`（房主在结算页直接发下一局，发牌者顺延） |
| `game:lobby` | C→S | `{}`（房主结算后回到大厅，可换座/改设置，再发下一局） |
| `game:state` | S→C | 房间公开状态 + 本人手牌 + 待收下的候选牌 + 换牌记录（底牌全场可见、手牌/候选牌仅本人，按玩家分别下发） |
| `game:result` | S→C | 每人手牌 / 底牌 / 幻想牌 / 牌型 / 喝酒量 |
| `room:kicked` | S→C | `{ message }`（被房主移出，客户端回进房页） |
| `room:profile` | S→C | `{ playerId, name, bubble }`（某人的昵称/气泡改了，各端就地更新那一行） |

## 测试

```bash
pnpm test
```
