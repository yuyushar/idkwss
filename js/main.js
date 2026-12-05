// =========================================================
// APPLICATION BOOTSTRAP
// =========================================================

document.getElementById("sheetsUrlInput").value = state.sheetsUrl;
requestAnimationFrame(renderLoop);

const nameInputEl = document.getElementById("inputStudentName");
if (nameInputEl) {
  setTimeout(() => {
    nameInputEl.focus();
  }, 60);
}
if (typeof AudioCore !== "undefined") {
  AudioCore.unlock();
}
