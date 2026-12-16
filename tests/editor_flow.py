import asyncio
from playwright.async_api import async_playwright
URL = 'file:///home/claude/stunts-reborn/dist/index.html'
OUT = '/home/claude/shots/'
PROJ = """(c) => { const g = window.__game, e = g.editor; const v = new g.scene.position.constructor(c[0], c[1], c[2]); v.project(e.camera); return [(v.x+1)/2*innerWidth, (1-v.y)/2*innerHeight]; }"""
HEAD = """() => { const e = window.__game.editor; const v = e.validation; const r = v.route; if (!r) return null; const last = r.pieces[r.pieces.length-1];
  const end = v.openEnds.find(o => o.piece === last.index && o.end === (last.reversed ? 0 : 1)); if (!end) return null;
  const D = [[0,1],[1,0],[0,-1],[-1,0]][end.dir]; const S = 24; const H = 4;
  return [Math.round(end.pos.x/S + D[0]*0.5)*S, end.level*H + 0.2, Math.round(end.pos.z/S + D[1]*0.5)*S]; }"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width':1280,'height':720})
        logs = []
        pg.on('pageerror', lambda e: logs.append(f'PAGEERROR: {e}'))
        pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
        await pg.goto(URL); await pg.wait_for_timeout(5000)
        await pg.evaluate("() => localStorage.clear()")
        await pg.click('[data-a=editor]'); await pg.wait_for_timeout(4000)
        await pg.keyboard.press('KeyF'); await pg.wait_for_timeout(500)
        seq = [('road','straight2'),('curves','curveR'),('road','straight'),('road','checkpoint'),('stunts','jumpS'),('road','straight'),('curves','curveR'),('elevation','slopeUp'),('road','straight'),('elevation','slopeDown'),('road','finish')]
        for cat, piece in seq:
            await pg.click(f'[data-cat={cat}]'); await pg.click(f'[data-p={piece}]')
            head = await pg.evaluate(HEAD)
            if not head: print('no head'); break
            await pg.evaluate("(h) => { const e = window.__game.editor; e.target.set(h[0], 0, h[2]); e.dist = 140; }", head)
            await pg.wait_for_timeout(300)
            xy = await pg.evaluate(PROJ, head)
            await pg.mouse.move(xy[0], xy[1]); await pg.wait_for_timeout(350)
            await pg.mouse.move(xy[0]+1, xy[1]); await pg.wait_for_timeout(350)
            st = await pg.evaluate("() => { const p = window.__game.editor.placement; return p && {ok:p.ok, snapped:p.snapped, reason:p.reason} }")
            await pg.mouse.click(xy[0]+1, xy[1]); await pg.wait_for_timeout(400)
            n = await pg.evaluate("() => window.__game.editor.track.pieces.length")
            print(piece, st, 'pieces=', n)
        await pg.mouse.move(640, 360)
        await pg.wait_for_timeout(800)
        await pg.screenshot(path=OUT+'08_editor_built.png')
        val = await pg.evaluate("() => { const v = window.__game.editor.validation; return {ok: v.ok, errors: v.errors, warnings: v.warnings} }")
        print('VALID', val)
        await pg.keyboard.press('Control+z'); await pg.wait_for_timeout(500)
        print('after undo', await pg.evaluate("() => window.__game.editor.track.pieces.length"))
        await pg.keyboard.press('Control+y'); await pg.wait_for_timeout(500)
        print('after redo', await pg.evaluate("() => window.__game.editor.track.pieces.length"))
        await pg.click('[data-e=save]'); await pg.wait_for_timeout(300)
        print('saved tracks', await pg.evaluate("() => JSON.parse(localStorage.getItem('stuntsReborn.v1.tracks')).length"))
        await pg.click('[data-e=test]'); await pg.wait_for_timeout(5000)
        await pg.keyboard.down('KeyW'); await pg.wait_for_timeout(4000)
        await pg.screenshot(path=OUT+'09_testdrive.png')
        await pg.keyboard.up('KeyW')
        print('TEST', await pg.evaluate("() => { const g = window.__game; return {state:g.state, mode:g.session?.mode, phase:g.phase, t:g.race?.time} }"))
        await pg.keyboard.press('Escape'); await pg.wait_for_timeout(500)
        await pg.click('[data-a=editor]'); await pg.wait_for_timeout(3000)
        print('BACK', await pg.evaluate("() => { const g = window.__game; return {state:g.state, pieces:g.editor.track.pieces.length} }"))
        await pg.screenshot(path=OUT+'10_back_in_editor.png')
        print('\n'.join(logs[:20]))
        await b.close()
asyncio.run(main())
