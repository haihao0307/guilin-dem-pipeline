# Material Mother R14

首页采用 [R08 靠谱锚钉](https://haihao0307.github.io/guilin-dem-pipeline/kaopu-material-workbench/house-material-mother-r08/index.html?v=37941f7d) 的标志、十一张素材卡片和实验室入口。案例内是满幅实时画面和底部单行控件。

- 底栏「水膜」可快速预览。在「参数」里分别调岩面水膜、苔叶水膜、水膜粗糙度、断续程度和斑纹尺度。水膜随观察角度和光照变化，额外水膜默认从零开始。01 的原有湿石光泽来自原材质参数。
- 01–10 共用水膜参数与 GLSL 反射函数。覆苔岩和张力铁链的岩石也接受相同的参数。覆苔岩的苔垫和苔叶使用各自的湿润响应，铁链承载岩继续通过各自的表面求安装点。
- 02 将鼓起的苔垫、扎根的短束和叶片受光分开表达，覆盖、高度、密度和荧光数量各自可调。苔层受原岩轮廓约束，荧光各自只补亮附近岩面。
- 11 的 WebGPU 裸岩材质用岩石坐标下的连续矿物函数求底色、微起伏和粗糙度。颜料、细节尺度和水膜量能独立求值。兼容模式使用其版本的材质实现。

形体种子和材质分开记录，显示网格与缓冲在运行时生成。实验室的外部运行库和仍被使用的上游实现保留署名与 [岩石来源说明](rock/ROCK_FUNCTIONS.md)。固定的 [R13 预览](https://haihao0307.github.io/guilin-dem-pipeline/kaopu-material-workbench/house-material-mother-r13/index.html?v=9a04300d) 可用于对照。
