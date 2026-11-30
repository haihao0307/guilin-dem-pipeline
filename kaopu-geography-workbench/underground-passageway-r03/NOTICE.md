# 岩壁地道 R03

原作 Underground Passageway © Shane (2018)。[原作](https://www.shadertoy.com/view/XdcfDf) · [Shadertoy 许可条款](https://www.shadertoy.com/terms) · [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/)。

作为非商业学习案例接入。按 Shadertoy 默认着色器许可标注。[历史 API 档案](https://github.com/GabeRundlett/shadertoy-api-shaders/blob/f6d538adf936215ccf2d11ba9b4a6c79ccb448c5/shaders/XdcfDf.json)中两段着色器未声明不同许可，本次无法从原站直接复核。外部岩石纹理仍归原权利人，此项目不托管纹理副本。

- Image 完整保留用户提供的原始字节，与历史 API 档案的代码在换行归一后相同。
- Buffer A 直接提取自同一档案。保留线性重复采样和自身帧反馈。Image 的 iChannel0 读取 Buffer A，iChannel1 读取原岩石纹理，采用 mipmap、repeat、翻转 Y，保持非 sRGB 采样。
- 工作台以 SHA-256 验证[固定提交上的同名原纹理镜像](https://github.com/brisingre/shadertoy-media/blob/b18a7804be115128b3ec858d8397f875c5424530/media/a/79520a3d3a0f4d3caa440802ef4362e99d54e12b1392973e4ea321840970a88a.jpg)。附件通道预览不参与运行。
- KAOPU 只添加中文名称、WebGL2 运行外壳与工作台入口。画面采样与 Buffer A 采样可分别设定，默认一同调整。独立调整后可用「跟随画面」恢复两个原作通道共用分辨率。

