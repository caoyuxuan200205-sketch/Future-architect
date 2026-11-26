// Deliberately classic ES5: report entry-module failures even before React starts.
(function () {
  var started = false;
  var failure = "";
  var code = "entry-loading";
  function render() {
    if (started) return;
    var message = document.getElementById("boot-message");
    var details = document.getElementById("boot-details");
    var retry = document.getElementById("boot-retry");
    if (message && failure) message.textContent = failure;
    if (details) details.textContent = "版本：H5-v3\n阶段：" + code + "\n入口协议：" + location.protocol + "\n" + navigator.userAgent;
    if (retry) {
      retry.hidden = !failure;
      retry.onclick = function () { location.reload(); };
    }
  }
  var timeout = setTimeout(function () {
    code = "entry-timeout";
    failure = "游戏程序加载时间较长。请检查网络后重试；若仍失败，请将诊断信息截图反馈。";
    render();
  }, 15000);
  function onError(event) {
    if (started) return;
    var target = event.target;
    if (target && (target.tagName === "SCRIPT" || target.tagName === "LINK")) {
      code = "entry-resource-failed";
      failure = "游戏程序未能完整加载，请检查网络后重试。";
    } else if (event.message) {
      code = "entry-execution-failed";
      failure = "当前环境无法启动游戏，请将诊断信息截图反馈。";
    } else return;
    clearTimeout(timeout);
    render();
  }
  window.addEventListener("error", onError, true);
  document.addEventListener("DOMContentLoaded", render);
  window.addEventListener("arch-app-started", function () {
    started = true;
    clearTimeout(timeout);
    window.removeEventListener("error", onError, true);
    var panel = document.getElementById("boot-status");
    if (panel) panel.parentNode.removeChild(panel);
  });
})();
