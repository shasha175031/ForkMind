# 小美与千问的安卓询价

只需要比价时，可以在网页切换到「真实比价」生成询价词，自行粘贴到小美、千问 App，或在支持外卖能力的千问网页端对话。每次复制一条脱敏回复到对应来源的「录入报价」中核对。不同账号和客户端可能无法给出完整的外卖核价卡片。

## 可选的 Android 辅助流程

需要一台本人的安卓手机，已安装并登录目标 App。电脑需有 Python 3.9+、Node.js 20+ 和 [Android SDK Platform-Tools](https://developer.android.com/tools/releases/platform-tools)。在本人手机上开启 USB 调试，仅授权可信电脑。用 `adb devices` 确认可用设备。操作完成后可撤销授权、关闭调试。以下命令从 ForkMind 根目录运行。

```sh
python3 -B connectors/inquire.py --source both --out quotes.json
```

1. 在电脑输入无敏感信息的需求，核对配送区域、人数和规格。
2. 默认只输出询价文本。自己在 App 新会话里发送需求，看到结果再按回车，程序读取当前一屏可访问的文字。一个设备上的两个 App 依次处理。可用 `--source xiaomei` 或 `--source qianwen` 只处理一方，或 `--serial 序列号` 指定设备。
3. 终端仅解析单个标签里具有完整字段的报价。与手机核对后按 y 收录，其他输入跳过。某渠道失败不影响另一渠道。输出文件包含原始询价文本和已核实字段，不要包含个人信息，不要分享或提交到仓库。已存在的文件不会覆盖。
4. 在「真实比价」下点「导入已核实的报价文件」打开 quotes.json。也可继续手动添加麦当劳与跑腿报价。

希望用电脑尝试唤起 App 的文字分享时，可额外传 `--share`。每个 App 都需单独输入明确的分享确认语。此步骤调用 Android 的 [ACTION_SEND 定向分享](https://developer.android.com/develop/ui/compose/sharing/send)，会把文本交给指定 App；它可能直接处理，可能需要你在手机确认，也可能根本不支持。脚本不会模拟点击发送、下单或支付。确认当前账号没有自动执行交易的授权，若不能确定，请只手工核价。没有提供第三方 A2A API，也没有后台自动收发。

## 已经有报价时

```sh
python3 -B connectors/android.py --source xiaomei
python3 -B connectors/android.py --source qianwen
```

只打印前台应用价格附近的可访问文字。过滤常见个人信息只是辅助，请自行复核。只接受小美和千问独立 App 的对应包名，不采集美团主 App 其他界面。验证码、图片卡片、隐藏控件、不同包名以及缺少价格等场景请手动处理。不会留存屏幕截图或界面树。当前只用合成界面做了离线测试，未在真机上验证。
