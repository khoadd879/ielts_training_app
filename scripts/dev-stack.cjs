const { spawn } = require('node:child_process');
const { existsSync, readFileSync } = require('node:fs');
const { join, resolve } = require('node:path');
const { parseEnv } = require('node:util');

const root = resolve(__dirname, '..');
const worker = join(root, 'ai-workers', 'grading-worker');
const writing = join(root, 'ai-workers', 'writing-model', 'server.py');
const acoustic = join(root, '..', 'audio-pron-service');
const useProcessGroups = process.platform !== 'win32';

function loadEnv(path) {
  return existsSync(path) ? parseEnv(readFileSync(path, 'utf8')) : {};
}

const appEnv = loadEnv(join(root, '.env'));
const workerEnv = loadEnv(join(root, 'ai-workers', '.env'));
const env = { ...appEnv, ...workerEnv, ...process.env };
const skipDocker = ['1', 'true', 'yes'].includes(String(env.DEV_SKIP_DOCKER || '').toLowerCase());
const requiredDockerServices = (env.DEV_DOCKER_REQUIRED || 'redis rabbitmq')
  .split(/[\s,]+/)
  .filter(Boolean);
const optionalDockerServices = (env.DEV_DOCKER_WORKERS ?? 'ai-chatbot-worker')
  .split(/[\s,]+/)
  .filter(Boolean);
const writingPort = env.WRITING_MODEL_PORT || '11435';
const venv = join(root, '..', 'training-workspace', '.venv');
const venvPython = useProcessGroups ? join(venv, 'bin', 'python') : join(venv, 'Scripts', 'python.exe');
const python = env.WRITING_MODEL_PYTHON || (existsSync(venvPython) ? venvPython : (useProcessGroups ? 'python3' : 'python'));
const acousticVenvPython = useProcessGroups
  ? join(acoustic, '.venv', 'bin', 'python')
  : join(acoustic, '.venv', 'Scripts', 'python.exe');
const acousticPython = env.AUDIO_PRON_PYTHON || (existsSync(acousticVenvPython) ? acousticVenvPython : python);
const acousticPort = env.AUDIO_PRON_PORT || '8002';
const localAcousticUrl = `http://127.0.0.1:${acousticPort}`;

const nestCli = join(root, 'node_modules', '@nestjs', 'cli', 'bin', 'nest.js');
const tsNode = join(worker, 'node_modules', 'ts-node', 'dist', 'bin.js');
const sharedDist = join(root, 'ai-workers', 'shared', 'dist', 'index.js');
if (!existsSync(nestCli) || !existsSync(tsNode) || !existsSync(sharedDist)) {
  console.error('Install dependencies for the backend and grading worker, and build ai-workers/shared before running dev.');
  process.exit(1);
}

const modelEnv = { ...env, WRITING_MODEL_PORT: writingPort };
if (env.WRITING_ADAPTER_DIRECTORY && !env.WRITING_MODEL_ADAPTER) {
  modelEnv.WRITING_MODEL_ADAPTER = resolve(root, env.WRITING_ADAPTER_DIRECTORY);
}
if (env.WRITING_HF_HUB_CACHE) modelEnv.HF_HUB_CACHE = resolve(root, env.WRITING_HF_HUB_CACHE);

const children = [];
let stopping = false;

function signalChild(child, signal) {
  if (child.pid === undefined) return;
  try {
    if (useProcessGroups) process.kill(-child.pid, signal);
    else if (child.exitCode === null && child.signalCode === null) child.kill(signal);
  } catch (error) {
    if (error.code !== 'ESRCH') console.error(error.message);
  }
}

function stop(code, signal = 'SIGTERM') {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) signalChild(child, signal);
  setTimeout(() => {
    for (const child of children) signalChild(child, 'SIGKILL');
  }, 5000).unref();
}

function start(name, command, args, cwd, childEnv, required = true) {
  console.log(`Starting ${name}…`);
  const child = spawn(command, args, { cwd, env: childEnv, stdio: 'inherit', detached: useProcessGroups });
  children.push(child);
  child.on('error', error => {
    console.error(`${name} could not start: ${error.message}`);
    if (required) stop(1);
  });
  child.on('exit', (code, signal) => {
    if (stopping) return;
    console.error(`${name} exited (${code ?? signal}).`);
    if (required) stop(code || 1);
  });
  return child;
}

async function startGradingWorker() {
  let acousticUrl = env.AUDIO_PRON_SERVICE_URL?.trim();
  if (!acousticUrl) {
    const child = start('Speaking acoustic model', acousticPython, [
      '-m', 'uvicorn', 'app:app', '--host', '127.0.0.1', '--port', acousticPort,
    ], acoustic, { ...env, AUDIO_PRON_DEVICE: env.AUDIO_PRON_DEVICE || 'cpu' }, false);

    const deadline = Date.now() + 60_000;
    while (!stopping && child.pid && child.exitCode === null && child.signalCode === null && Date.now() < deadline) {
      try {
        const response = await fetch(`${localAcousticUrl}/health`, { signal: AbortSignal.timeout(1000) });
        if (response.ok && (await response.json()).checkpoint_loaded === true) {
          acousticUrl = localAcousticUrl;
          break;
        }
      } catch {
        // Uvicorn accepts connections after the checkpoint has loaded.
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }

    if (stopping) return;
    if (!acousticUrl) {
      console.warn('Speaking acoustic model unavailable. Check audio-pron-service/requirements.txt and the checkpoint. Speaking will use transcript-only scores.');
      signalChild(child, 'SIGTERM');
    }
  }

  start('grading worker', process.execPath, [tsNode, 'src/index.ts'], worker, {
    ...env,
    PORT: env.GRADING_WORKER_PORT || '3001',
    MAIN_APP_URL: env.MAIN_APP_URL || `http://127.0.0.1:${process.env.PORT || appEnv.PORT || '3000'}`,
    WRITING_MODEL_URL: `http://127.0.0.1:${writingPort}`,
    AUDIO_PRON_SERVICE_URL: acousticUrl || '',
  });
}

function runCommand(command, args, cwd) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(command, args, { cwd, env: process.env, stdio: 'inherit' });
    child.on('error', rejectPromise);
    child.on('exit', (code, signal) => {
      if (code === 0) resolvePromise();
      else rejectPromise(new Error(`${command} ${args.join(' ')} exited with ${code ?? signal}`));
    });
  });
}

async function ensureDockerInfra() {
  if (skipDocker) {
    console.log('Skipping Docker startup (DEV_SKIP_DOCKER is set).');
    return;
  }
  if (!existsSync(join(root, 'docker-compose.yml'))) return;

  if (requiredDockerServices.length > 0) {
    console.log(`Ensuring Docker infra is healthy (${requiredDockerServices.join(', ')})…`);
    try {
      await runCommand(
        'docker',
        ['compose', 'up', '-d', '--no-build', '--no-recreate', '--wait', ...requiredDockerServices],
        root,
      );
    } catch (error) {
      throw new Error(
        `Failed to start required Docker services (${requiredDockerServices.join(', ')}). ` +
          `Make sure Docker daemon is running, or set DEV_SKIP_DOCKER=1 if managing them manually.\n` +
          `Details: ${error.message}`,
      );
    }
  }

  if (optionalDockerServices.length > 0 && !stopping) {
    console.log(`Ensuring Docker workers (${optionalDockerServices.join(', ')})…`);
    try {
      await runCommand(
        'docker',
        ['compose', 'up', '-d', '--no-build', '--no-recreate', ...optionalDockerServices],
        root,
      );
    } catch (error) {
      console.warn(
        `Optional Docker worker(s) (${optionalDockerServices.join(', ')}) could not start: ${error.message}`,
      );
    }
  }
}

process.once('SIGINT', () => stop(130, 'SIGINT'));
process.once('SIGTERM', () => stop(143));

async function main() {
  await ensureDockerInfra();
  if (stopping) return;

  start('Writing model', python, [writing], root, modelEnv);
  start('NestJS API', process.execPath, [nestCli, 'start', '--watch'], root, {
    ...process.env,
    REDIS_URL: env.REDIS_URL || 'redis://127.0.0.1:6380',
  });
  await startGradingWorker();
}

main().catch(error => {
  console.error(`Starting the dev stack failed: ${error.message}`);
  stop(1);
});
