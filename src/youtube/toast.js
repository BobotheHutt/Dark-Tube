// Shows a short message in the corner of the page, with an optional Undo button.

const TOAST_DURATION_MS = 6000;

function showToast(message, onUndo) {
  document.getElementById("dark-tube-toast")?.remove();

  const toast = document.createElement("div");
  toast.id = "dark-tube-toast";
  toast.setAttribute("role", "status");
  toast.textContent = message;

  if (onUndo) {
    const undo = document.createElement("button");
    undo.textContent = "Undo";
    undo.addEventListener("click", onUndo, { once: true });
    toast.append(undo);
  }

  document.body.append(toast);
  setTimeout(() => toast.remove(), TOAST_DURATION_MS);
}
