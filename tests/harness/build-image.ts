// Runs once before the tests: builds a MissionFlow image with this plugin in
// it. Docker keeps the slow layers, so only the first run takes minutes.
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { PLUGIN_FOLDER, TEST_IMAGE } from './plugin.ts'

/** The MissionFlow to test with. */
const MF_IMAGE = process.env.MF_IMAGE ?? 'clutchlabsapp/mission-flow:latest'

/** The version of an image and the commit it was built from, which it prints:
 *  2026.12.21 (abc1234). */
function builtFrom(image: string): { version: string; commit: string } {
  const said = execFileSync('docker', ['run', '--rm', image, 'version'], { encoding: 'utf8' })
  const [, version, commit] = /(\d[\w.-]*)(?: \(([0-9a-f]{7,40})\))?\s*$/.exec(said) ?? []
  if (!version) throw new Error(`${image} doesn't say which version it is.`)
  const from = process.env.MF_COMMIT ?? commit
  if (!from) throw new Error(`${image} doesn't say which commit it was built from, so its test tool can't be found. Set MF_COMMIT to a commit of github.com/clutchlabsapp/mission-flow.`)
  return { version, commit: from }
}

export default function buildImage() {
  const { version, commit } = builtFrom(MF_IMAGE)
  console.log(`Testing with ${MF_IMAGE} (${commit}). The first run downloads and builds what it needs, which takes a few minutes.`)
  execFileSync('docker', [
    'build', '--quiet', '--tag', TEST_IMAGE,
    '--build-arg', `MF_IMAGE=${MF_IMAGE}`, '--build-arg', `MF_COMMIT=${commit}`,
    '--build-arg', `MF_VERSION=${version}`,
    '--file', join(import.meta.dirname, 'Dockerfile'), PLUGIN_FOLDER,
  ], { stdio: ['ignore', 'ignore', 'inherit'] })
}
