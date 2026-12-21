/** Keep the installed app on disk, but leave the previous audit's renderer and debugger behind (0454). */
export async function measureInstalled(url, profile, open, measure) {
  const context = await open(profile);
  try {
    const result = await measure();
    const installed = result?.artifacts.DevtoolsLog.some(
      ({ method, params }) =>
        method === 'Network.responseReceived' &&
        params.type === 'Document' &&
        params.response.url === url &&
        params.response.fromServiceWorker
    );
    if (!installed || result.lhr.finalDisplayedUrl !== url)
      throw new Error(`Expected the installed app to serve and display ${url}`);
    return result;
  } finally {
    await context.close();
  }
}
