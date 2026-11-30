# 便岷学习中心

面向中文母语零基础学习者的西班牙语 A1 网站。包括课程讲解、字母点读、辅音拼读、听力和互动练习。

线上入口 https://xiyu-con-eli.netlify.app/

## 文件

- `site/` 包含可独立运行的网站源码、12 课教材、练习、配图和音视频。
- `materials/` 包含先前从教师 PPT 提取的课件文字。U 盘上的 PPT 原件当前不可访问，因此本次未收录原始 PPT。
- `scripts/` 包含密码入口及加密发布脚本。
- `site/media/voice-credits.txt` 记录音频作者、来源、许可与剪辑方式。

## 本地预览

在仓库根目录执行：

```sh
python3 -m http.server 8000 --directory site
```

浏览器访问 http://localhost:8000/。练习记录保存在本机浏览器。

## 构建密码访问版本

```sh
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install -r requirements.txt
python3 scripts/build_private.py
```

按提示输入课程密码，脚本生成 `build/` 和 `release.zip`。将 ZIP 上传到现有 Netlify 项目的部署页即可发布。也可通过环境变量 `COURSE_PASSWORD` 传入密码。密码不写入代码库。

构建使用 PBKDF2 与 AES-GCM 加密课程文件，浏览器解密后学习。公开仓库里的 `site/` 是可下载的原始教材，网站密码仅控制发布版本的入口，无法阻止从公开仓库读取教材。

## 素材说明

素材保留各自授权，第三方音频请遵守来源记录中的许可。部分音节来自真人词典录音裁切，部分例词和句子为合成语音。录音文件存在与能播放不等于已完成人工逐条发音审校。

本仓库没有附带本机凭证、课程密码、聊天截图、模型权重或工具缓存。
