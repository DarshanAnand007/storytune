// Runs only when the user clicks the toolbar icon. That click grants
// temporary access to the current tab, so no site permissions are needed.
chrome.action.onClicked.addListener(async (tab) => {
  // Both calls must start before any await, while the click still counts.
  const opened = chrome.sidePanel.open({ windowId: tab.windowId });
  const captured = chrome.tabs.captureVisibleTab(tab.windowId, {
    format: "jpeg",
    quality: 85,
  });

  const [panel, image] = await Promise.allSettled([opened, captured]);
  if (panel.status === "rejected") console.error(panel.reason);

  // Session storage is kept in memory and cleared when Chrome closes.
  await chrome.storage.session.set({
    capture:
      image.status === "fulfilled"
        ? { id: Date.now(), dataUrl: image.value }
        : { id: Date.now(), error: "Chrome does not allow capturing this page." },
  });
});
