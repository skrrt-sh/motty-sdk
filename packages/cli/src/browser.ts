function opener(url: string): string[] | undefined {
  switch (process.platform) {
    case 'darwin':
      return ['open', url];
    case 'win32':
      // An empty argument is passed as "", the window title start wants first,
      // and cmd would end the command at a bare &.
      return ['cmd', '/c', 'start', '', url.replaceAll('&', '^&')];
    default: {
      const { DISPLAY, WAYLAND_DISPLAY } = Bun.env;
      return DISPLAY || WAYLAND_DISPLAY ? ['xdg-open', url] : undefined;
    }
  }
}

/** Whether the browser was asked to open url. */
export async function openBrowser(url: string): Promise<boolean> {
  const command = opener(url);
  if (command === undefined) return false;
  let child: Bun.Subprocess;
  try {
    child = Bun.spawn(command, { stdio: ['ignore', 'ignore', 'ignore'] });
  } catch {
    return false;
  }
  child.unref();
  // xdg-open can stay until the browser it started quits, so it is not waited on.
  if (command[0] === 'xdg-open') return true;
  return (await child.exited) === 0;
}
