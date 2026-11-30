# 财富路线

财富路线是一个在浏览器里运行的个人财务工作台。把不同账户的收支放进同一本账，再用月度趋势、消费占比和财富地图回答三个问题：钱从哪来，花到了哪，还剩多少。项目用原生 JavaScript、HTML 和 CSS 编写，构建后是一份可以离线打开的网页。

[打开在线演示](https://aurora-lucas365.github.io/wealth-route/) · [下载离线网页](https://raw.githubusercontent.com/Aurora-Lucas365/wealth-route/main/docs/index.html)

## 可以做什么

- **记账与归类**。记录收入、支出、退款和账户互转。用途不明的消费进入待分类清单，留待核对。
- **导入与对账**。支持微信支付 XLSX、支付宝 CSV、匹配版式的招商银行文字 PDF，以及含日期和金额的通用表格。支持预览和核对重复候选。
- **看清资金变化**。查看六个月的收入、净支出和两者之差，按期间分析消费占比，并查看账户余额和资产分布。
- **预算与目标**。记录生活预算、心愿、赚钱项目和复盘笔记。账本可导出加密备份，也支持导出 CSV、Excel 和 Markdown。

## 快速试用

1. 下载源码并解压，用 Chrome 或 Edge 打开 [docs/index.html](docs/index.html)。页面会先展示虚构样例，可以直接浏览报表。
2. 点「开始自己的空账本」，在「财富地图」添加账户，再用「＋ 记一笔」保存第一笔流水。也可以点「导入账单」选择本地文件，在预览后确认入账。
3. 想试用表格导入时，可以使用 [示例账单.csv](示例账单.csv)。表里有收入、两笔同额消费和一笔退款，适合验证分类和重复识别。

## 从源码构建

需要 Node.js 22.13 或更高版本。仓库中的 `docs/index.html` 是已构建成品。修改源码后，运行以下命令重新生成网页。

```sh
git clone https://github.com/Aurora-Lucas365/wealth-route.git
cd wealth-route
npm install
npm run build
```

| 文件 | 用途 |
| --- | --- |
| `core.js`、`classify.js` | 金额计算、报表范围、消费分类 |
| `statements.js` | 账单识别、跨来源核对和文件导出 |
| `ui.js`、`index.src.html`、`styles.css` | 界面、本地保存和备份恢复 |
| `build.mjs`、`docs/index.html` | 构建脚本、可直接打开的离线网页 |

如需自行托管，可把 GitHub Pages 的发布来源设置为仓库分支的 `/docs`。更新时重新构建并提交该文件夹即可。 [GitHub Pages 发布设置](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## 数据保存与迁移

账单文件在浏览器内解析，记录存入当前浏览器的本地存储。浏览器、设备和打开地址改变时，使用「数据工具 → 导出完整备份」和「恢复备份」迁移。恢复会替换目标账本，需输入备份密码。清理浏览器数据前先备份。当前版本的账户与流水没有自动跨设备同步。

收入含家庭支持及其他已确认收入。转账单列，消费退款按到账日扣减净支出。PDF 导入依赖账单版式，扫描件需要先转成带可选文字的文件。建议在确认入账前核对重复、用途不明和覆盖不全的记录。

JSZip 和 PDF.js 的许可文本见 [licenses/](licenses/)。
