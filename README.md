# 留学账本

手机优先的本地记账网页，适配 iPhone 大屏，支持马币与人民币双币显示、生活费周期、帮买垫付与回款跟踪。

## GitHub Pages

本项目是无需构建的静态网站，可以直接从 `main` 分支根目录发布：

1. 打开仓库的 **Settings → Pages**。
2. 在 **Build and deployment** 中选择 **Deploy from a branch**。
3. 分支选择 `main`，目录选择 `/ (root)`。
4. 保存后等待 GitHub Pages 完成首次发布。
5. 在 iPhone Safari 打开发布网址，选择“分享 → 添加到主屏幕”。

## 本地预览

```powershell
node server.mjs
```

然后打开 `http://localhost:4173`。手机与电脑连接同一 Wi-Fi 时，也可以使用电脑的局域网 IP 访问。

## 功能

- 马币与人民币双币记账和显示。
- 每日公开参考汇率、本地缓存与手动汇率。
- 人民币生活费周期、固定到账和临时追加。
- 帮买垫付、待回款和自动生成回款收入。
- 银行卡、微信、TNG、支付宝和现金账户。
- 分类统计、每日走势、账单筛选。
- 离线缓存、PWA 安装和 JSON 导入导出。

## 数据说明

- 账单保存在当前浏览器 localStorage 中，不会上传到 GitHub 或任何自建服务器。
- 汇率通过 Frankfurter 公开接口获取，并保存在本机作为离线备用。
- 设置页支持导出和导入 JSON 备份。
- 清除 Safari 网站数据会删除本地账本，请定期导出备份。
