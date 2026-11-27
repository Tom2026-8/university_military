# 大学军事刷题工具

- 在本目录开发。用户打开的入口是本目录根部的 `university_military.html`。源文件在 `dev`，用 `python dev/build_quiz.py` 生成同一路径的 HTML。
- 升级时沿用 `university-military-quiz:v1` 旧记录的读取方式，并保留 `university-military-quiz:v1:active-record` 所指向的新记录。数据结构需要调整时，先迁移旧记录并验证题号、选项、当前题和五级错题集均可读回。
- 发布时只更新 HTML 和开发文件。用户的浏览器存储和 Cookie 由 Chrome 保管。题库独立备份放在 `备份`，与打包源文件分开。重置在进度管理中由用户确认。
- 用独立的 Chrome 测试目录检查升级前后的续刷、重置和备份恢复。根据工作区约定，通过文件、程序接口或脚本完成开发与验证。
