if (new URLSearchParams(location.search).get("embedded") === "1") {
  document.documentElement.dataset.layout = "embedded";
}

try {
  const { startExperiment } = await import("./main.js");
  await startExperiment();
} catch (error) {
  window.kaopuLabStartupError = error.message;
  const status = document.querySelector("#status");
  status.hidden = false;
  status.textContent = `学生铁链加载失败：${error.message}`;
  console.error(error);
}
