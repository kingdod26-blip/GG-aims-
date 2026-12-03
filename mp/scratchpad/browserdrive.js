/* A test server for playing the mission in a browser: the real server.js
   on port 8296 with its insides reachable. Write JS to scratchpad/drive.tmp,
   then RENAME it to drive.cmd (written in place it can be read half-done)
   and it is run here (T = { rooms, DATA, BOSS, RUN, ... }); what it returns
   lands in scratchpad/drive.out. Short timers so a run can be walked
   through in minutes. node scratchpad/browserdrive.js */
process.env.PORT = process.env.PORT || '8296';
const fs = require('fs'), path = require('path'), Module = require('module');
const file = path.join(__dirname, '..', 'server.js');
const src = fs.readFileSync(file, 'utf8') + '\n;module.exports.__t = { rooms, DATA, BOSS, RUN, eliminate, lockStart, missionSend, runSend };\n';
const m = new Module(file, module); m.filename = file; m.paths = Module._nodeModulePaths(path.dirname(file));
m._compile(src, file);
const T = m.exports.__t;
T.DATA.dlMs = 3000; T.DATA.copyMs = 2000;
const CMD = path.join(__dirname, 'drive.cmd'), OUT = path.join(__dirname, 'drive.out');
try { fs.unlinkSync(CMD); } catch (e) {}
setInterval(() => {
  let s; try { s = fs.readFileSync(CMD, 'utf8'); fs.unlinkSync(CMD); } catch (e) { return; }
  let r; try { r = (new Function('T', 'room', s))(T, [...T.rooms.values()].find(q => q.mode === 'mission')); } catch (e) { r = 'ERR ' + e.stack; }
  try { fs.writeFileSync(OUT, typeof r === 'string' ? r : JSON.stringify(r, null, 1)); } catch (e) {}
}, 200);
