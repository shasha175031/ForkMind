# 用麦当劳中国 MCP 查询麦乐送报价

这是独立的只读命令行工具，需要 Python 3.9 或更高版本。它从麦当劳中国获取结果，网页不会自动读取查询结果或令牌。麦乐送适用于中国大陆，门店、菜品和优惠以账号及配送地址的实际返回为准。

## 连接账号

在 [麦当劳中国开放平台](https://open.mcd.cn/mcp) 登录，按官方说明激活 MCP 服务。以下命令从 ForkMind 根目录运行。Mac 默认的 zsh 可用隐藏输入读取令牌，粘贴时不要附加 Bearer 前缀。

```zsh
read -rs 'MCD_MCP_TOKEN?粘贴 MCP 令牌后按回车 '
echo
export MCD_MCP_TOKEN
python3 connectors/mcd.py tools
```

令牌仅通过环境变量传入。脚本固定访问官方 HTTPS 地址，不跟随重定向，不保存令牌或记录日志。工具输出可能包含个人地址等敏感信息，请避免录屏、转发或将结果写入公开文件。

## 从地址查到含配送费的总价

先查单个工具的 `inputSchema`，再按服务端给出的字段和类型传入一个 JSON 对象。工具定义可能变化，`tools` 只列出当前可用的白名单工具。查询地址若要求参数，先按工具定义补齐。

```sh
python3 connectors/mcd.py tools delivery-query-addresses
python3 connectors/mcd.py call delivery-query-addresses '{}'
python3 connectors/mcd.py tools delivery-query-stores
python3 connectors/mcd.py call delivery-query-stores -
```

最后一条命令等待读取标准输入。粘贴按实际参数定义填写的 JSON，回车后在空行按 Ctrl+D。涉及地址、门店或优惠时建议使用这种方式，避免把参数写进命令历史。其他工具按同样方法查询和调用。

| 步骤 | 工具 | 要核对的结果 |
|---|---|---|
| 选配送地点 | `delivery-query-addresses` | 选择账号中已有的目标地址 |
| 查可配送门店 | `delivery-query-stores` | 记录门店标识，后续均使用同一家店 |
| 选商品 | `query-meals`、`query-meal-detail` | 核对可售商品、数量、套餐选项和规格 |
| 查可用优惠 | `query-store-coupons` | 仅选本单适用的已有券 |
| 核价 | `calculate-price` | 核对商品、优惠、配送费和最终应付总价 |

另可使用 `query-nearby-stores` 与 `list-nutrition-foods` 查询附近门店与营养信息。脚本不支持下单、支付、新增地址、领券或取消订单。

## 在 ForkMind 比价

打开「真实比价」→「麦当劳」→「录入报价」，填写门店、商品及规格、实付总价、送达分钟数和评分。实付总价包含全部费用，按元填写。若核价结果明确以分计价，先除以 100，切勿重复加配送费。送达时间及评分可能未返回，可在同一门店的官方页面确认，缺失时请勿编造。请勿把原始地址、联系方式或令牌填进报价。

使用完后执行 `unset MCD_MCP_TOKEN`。遇到 401 请重新核对令牌，403 请检查账号权限，429 请稍后再试。

## 验证范围

本项目提供离线模拟测试，未用真实账号联调。运行 `python3 -B -m unittest discover -s tests -p test_mcd.py` 不会发起网络请求。

接入方式和工具名见 [麦当劳中国官方指南](https://github.com/M-China/mcd-mcp-server)。协议实现参考 MCP 的 [初始化流程](https://modelcontextprotocol.io/specification/2025-06-18/basic/lifecycle)和 [Streamable HTTP](https://modelcontextprotocol.io/specification/2025-06-18/basic/transports)。
