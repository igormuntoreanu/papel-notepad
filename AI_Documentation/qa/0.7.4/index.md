# Visual QA 0.7.4

Browser checks used the desktop bundle with a stub bridge. The Linux desktop app was also launched on this machine.

## Fixes verified

### Hover and right-click on Maximize open snap layouts

Resting the pointer on Maximize opens the snap layouts. The same flyout opens from a right-click. The macOS stub also shows Maximize and opens the flyout.

![Hover opens snap layouts](./snap-hover.png)

![macOS Maximize opens snap layouts](./snap-macos.png)

![Linux desktop hover opens snap layouts](./linux-hover-snap.png)

### A narrow window keeps the sheet list

At 640px the left sheet list stays visible beside the open sheet.

![Narrow window still shows the sheet list](./linux-narrow-side.png)

### Each note shows its save path

The open sheet and the board card show `/home/ubuntu/papel-notes/Untitled.papel`, and that file is on disk.

![Open sheet showing the file path](./linux-sheet-path.png)
