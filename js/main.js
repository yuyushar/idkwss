// =========================================================
// APPLICATION BOOTSTRAP
// =========================================================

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
