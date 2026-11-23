# 上架可勾选清单

新项目或形合复跑时，整表复制到对话进度里。

## 0 参数齐套

- [ ] 游戏展示名
- [ ] Android 包名
- [ ] 签名 MD5（32 小写无冒号）
- [ ] Dirichlet mediaId / mediaName / mediaKey
- [ ] 激励 spaceId
- [ ] 插屏 spaceId
- [ ] Banner spaceId（可后补）
- [ ] Tap Client ID
- [ ] Tap Client Token（仅本地 secrets）
- [ ] 隐私政策 https（与商店一致）
- [ ] 适龄（默认 8+）
- [ ] 工程路径

## 1 Dirichlet

- [ ] 测试媒体已建（应用 / Android / 非聚合）
- [ ] 激励位（竖屏游戏按竖屏）
- [ ] 插屏位（建议竖屏全屏）
- [ ] Banner 位（可选）
- [ ] 标准 SDK AAR 已放入 `libs/`
- [ ] 测试设备 Android ID 已加（联调需要时）

## 2 Tap

- [ ] 应用已创建（Maker）
- [ ] 包名 + MD5 已绑且与当前包一致
- [ ] TapTap 登录已开
- [ ] 合规认证（暂无版号）已开
- [ ] Client Token 已写入本地 secrets
- [ ] 商店隐私链接已填

## 3 工程

- [ ] 已从 merge-pets 拷广告壳或对齐等价文件
- [ ] GameConfig 展示名/包名/广告 ID/开关已填
- [ ] `ADS_ENABLED` / `TAP_AUTH_ENABLED` 正确
- [ ] 隐私不同意退出；广告同意夹在隐私
- [ ] 开局权限门（拒绝不能进主玩法；**TapPlay 须跳过/超时放行，见 reference「TapPlay 权限门卡死」**）
- [ ] 若勾选 TapPlay：真机「开始游戏」不卡在「正在申请权限…」
- [ ] 实名通过后才进主菜单
- [ ] 健康忠告 + 适龄图
- [ ] 激励 / 插屏（/ Banner）已接线

## 4 品牌

- [ ] 桌面名 = 展示名
- [ ] 图标已替换并装机可见
- [ ] 自定义开屏（logo + 名 + Made with）装机可见
- [ ] 重建后开屏未被默认 Cocos 冲掉

## 5 真机

- [ ] 冷启全链路通过
- [ ] 激励可播且发奖
- [ ] 插屏按频控出现
- [ ] Banner 约定页显示
- [ ] `DEV_CHEATS=false`，无调试框

## 6 商店材料

- [ ] 简介
- [ ] 首页推荐语
- [ ] 首次发布更新日志
- [ ] 开发者的话
- [ ] 截图 / 横宣
- [ ] （可选）无广告录屏包已录

## 7 发布

- [ ] Release 包；versionName/Code 已升
- [ ] 防沉迷勾选正确；TapPlay 默认不勾（若勾须已修权限门卡死并重传包）；无内购留空
- [ ] APK 已上传
- [ ] 定时/立即发布已设
- [ ] Dirichlet 正式开量计划已明确（可后于过审）
