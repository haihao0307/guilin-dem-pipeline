# Material Mother R15

首页采用 [R08 靠谱锚钉](https://haihao0307.github.io/guilin-dem-pipeline/kaopu-material-workbench/house-material-mother-r08/index.html?v=37941f7d) 的标志、十一张素材卡片和实验室入口。案例内是满幅实时画面和底部单行控件。

- 02 和 06 共用新的苔层。浅色附着斑贴岩，绿苔垫有连续底层和起伏，短茎叶按成簇的根点生长。苔层在原岩投影轮廓内求值。浅色附着、绿苔覆盖、苔毛密度和高度均有独立控件，荧光数量范围为 0–7。
- 11 四块主岩保持成熟覆苔默认参数，可分别改变覆盖、高度和风化浅斑量。浅灰裸岩仍来自矿物底色。WebGPU 逐簇实例化短茎和叶片，WebGL2 以表面起伏和着色表达苔层。原生荧光数量范围为 0–48。
- 01–10 先开出真正可交互的裸岩画面，首次着色器链接在后台准备苔层与荧光。岩石、水膜和苔层参数可以在同一布局下观察。换精度和调整参数共用已有的着色程序。

原生档保存形体函数、种子、材质和附着关系。显示网格与缓冲在运行时求值。实验室的外部运行库和仍被使用的上游实现保留署名与 [岩石来源说明](rock/ROCK_FUNCTIONS.md)。 [R14 对照版](https://haihao0307.github.io/guilin-dem-pipeline/kaopu-material-workbench/house-material-mother-r14/index.html?v=99ef2bff)
