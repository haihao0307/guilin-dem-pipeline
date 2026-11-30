# Material Mother R10

R10 针对 R09 01 湿石首帧失败只显示 `Error` 的问题。着色器和缓冲区启动过程保留失败阶段、资源名和可用的驱动错误。健康启动沿用现有三维函数、精度和材质。

首帧图形处理失败时，新建 WebGL2 上下文，重新构建当前案例，并以当前石形的固定参数编译同一套着色函数。兼容模式的 D1 像素预算以 960×540 面积为上限，仍按画布比例实绘。2K／4K 可从底栏选择。再次失败时，底栏保留具体失败阶段和三维重试入口。工作台仅提供实时画布和文字控件。

固定公网版本交付保留已发布的历史入口。 [Material Mother R09](https://haihao0307.github.io/guilin-dem-pipeline/kaopu-material-workbench/house-material-mother-r09/index.html?v=dd39a5c9) · [HOUSE 项目规则](../AGENTS.md)
