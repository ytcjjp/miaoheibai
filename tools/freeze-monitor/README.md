# 画面卡顿监控器

Windows 桌面工具，监控选定程序窗口内的 5 个自定义区域。每 2 秒读取一次可见窗口画面；任一区域连续 60 秒没有达到有效变化时，立即通过飞书自建应用机器人给指定本人发送消息。告警开始后每 120 秒再发一次，只有点击“停止监控”才结束这轮提醒，即使画面已恢复也是如此。

告警正文固定为：

```text
时间：2026-11-30 12:34:56
发现卡死问题
```

## 飞书准备

1. 使用智能体关联的飞书自建应用 App ID、App Secret。应用需启用机器人、获批 `im:message:send_as_bot` 权限、发布，并让本人处于可用范围。
2. 填入**该应用下本人**以 `ou_` 开头的 Open ID；无需邮箱。可在[飞书官方获取 Open ID 指引](https://open.feishu.cn/document/faq/trouble-shooting/how-to-obtain-openid)的 API Explorer 中选择**相同应用**，从组织架构选择本人并复制 Open ID；也可让已有 Aily 智能体的工作流在私聊中回显 `message.sender.openID`（[Aily 全局变量说明](https://aily.feishu.cn/hc/1u7kleqg_en70bqqj)）。App ID/Secret 只能标识应用，不能自动识别电脑操作者。填写后先点“发送测试消息”确认实际送达；更换 App ID 时软件会清除旧应用的 Open ID。
3. App Secret 不会写入 EXE。默认只存在于运行内存；勾选“记住密钥”后会以 Windows 当前用户 DPAPI 加密，保存在 `%APPDATA%\FreezeMonitor\settings.json`。不应在共用账号上启用记住密钥。

群自定义机器人 webhook 不能发送个人单聊。飞书要求长期密钥放在服务端；本单机工具让用户自行输入密钥，DPAPI 只是本机存储保护，不等同服务端保管。监控器只使用发送接口，不会另外连接该应用的消息事件通道，以免影响已在线的智能体。

官方参考：[发送消息](https://open.feishu.cn/document/uAjLw4CM/ukTMukTMukTM/reference/im-v1/message/create?lang=en-US)、[访问令牌](https://open.feishu.cn/document/uAjLw4CM/ukTMukTMukTM/authentication-management/access-token/tenant_access_token)。

## 使用

运行项目根目录的新版 `画面卡顿监控器-v1.2.exe`，选中目标程序窗口，点击“截取窗口画面”。这次手动截取会暂时将目标窗口置前，并短暂最小化监控器；在预览中依次选区域 1 至 5 并拖出矩形，然后点“启动监控”。启动后默认最小化自身，从任务栏恢复并点“停止监控”结束告警。

正式监控只读取屏幕像素和窗口进程号，不注入进程、不接管输入、不改变目标窗口焦点。划分预览时需要完整显示目标窗口；正式监控时每个选定区域只要完整处于屏幕内、未被不透明窗口遮挡，就能独立继续计时。锁屏、最小化时全部暂停，单个区域被遮挡或移出屏幕时只重置该区域的计时，恢复可见后重新计满 60 秒。**已经触发的两分钟飞书提醒不会因暂停或画面恢复而停止。**静止区域并不一定表示程序故障，请把区域选在正常情况下确实会变化的画面上。窗口关闭或程序重启后需停止并重新选择。

## 构建与检查

在项目根目录执行：

```powershell
.\tools\freeze-monitor\build.ps1
```

脚本使用 Python 3.13，在项目的 `.toolchain` 下创建虚拟环境并安装固定版本依赖，运行单元测试，再将单文件 EXE 输出到项目根目录。无需 Android 设备或模拟器。飞书真实送达须使用用户自己的应用配置点击“发送测试消息”；仓库测试仅模拟接口响应，不包含任何凭据。

旧版 EXE 正在运行时不要覆盖它。本次使用 `-OutputName '画面卡顿监控器-v1.2'` 并列生成新版；先停止旧版，再运行新版。
