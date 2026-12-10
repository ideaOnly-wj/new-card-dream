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
npm install
npm run dev
```

生产（构建后单进程同时托管静态页和 Socket）：

```bash
npm install
npm run build
HOST=0.0.0.0 PORT=3000 npm start
```

手机与电脑连同一 WiFi，浏览器打开 `http://<电脑局域网IP>:3000`，建房、扫码加入、发牌。macOS 查 IP：`ipconfig getifaddr en0`。

连不上时检查：服务是否监听 `0.0.0.0`、防火墙是否放行 3000、手机与电脑是否同网段（关掉 VPN）。

## 规则要点

- 牌型：豹子 > 同花顺 > 同花 > 顺子 > 对子；无散牌，无 235 吃豹子。
- 幻想牌由服务端按「当前手牌 + 底牌能凑出的最优牌型」生成，开牌时才下发。
- 平局先比手牌点数，再比手牌最大牌花色：黑桃 > 红桃 > 梅花 > 方块。
- 过免费；换手牌分两步：先抽一张候选牌给自己搓开看，点「收下」才真正换牌并即时喝 1×基数（抽了就必须收下）；换底牌即时喝 2×基数。换完仍由当前玩家说话直到「过」。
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
npm test
```
