import { artifactResource, profileFetchUrl, type ProfileArtifact, type VersionCode } from './catalog'

// 剖面资源只在用户点击「查看沿线剖面」后才发起请求；
// 第一次请求被中断时由调用方展示「重试」，重试仍走同一资源地址。

export class ProfileLoadError extends Error {
  constructor(message: string, readonly cause?: unknown) {
    super(message)
    this.name = 'ProfileLoadError'
  }
}

/** 单次加载尝试（不做自动重试，重试由页面上的按钮显式触发） */
export async function fetchProfileArtifact(
  regNo: string,
  versionCode: VersionCode,
  signal?: AbortSignal,
): Promise<{ artifact: ProfileArtifact; resource: string; url: string }> {
  const resource = artifactResource(regNo, versionCode)
  const url = profileFetchUrl(resource)
  let response: Response
  try {
    response = await fetch(url, { headers: { Accept: 'application/json' }, signal, cache: 'no-store' })
  } catch (error) {
    if ((error as Error)?.name === 'AbortError') throw error
    throw new ProfileLoadError(`剖面资源连接中断：${(error as Error)?.message ?? '网络错误'}`, error)
  }
  if (!response.ok) {
    throw new ProfileLoadError(`剖面资源响应异常（HTTP ${response.status}）`)
  }
  let artifact: ProfileArtifact
  try {
    artifact = (await response.json()) as ProfileArtifact
  } catch (error) {
    throw new ProfileLoadError('剖面资源内容无法解析', error)
  }
  if (artifact.sketchRegNo !== regNo || artifact.versionCode !== versionCode) {
    throw new ProfileLoadError(
      `剖面原件与所选草图不一致：资源标注 ${artifact.sketchRegNo}/${artifact.versionCode}，请求 ${regNo}/${versionCode}`,
    )
  }
  return { artifact, resource, url }
}
