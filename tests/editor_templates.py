import asyncio
from playwright.async_api import async_playwright
URL = 'file:///home/claude/stunts-reborn/dist/index.html'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width':1280,'height':720})
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(5000)
        await pg.evaluate("() => localStorage.clear()")
        await pg.click('[data-a=editor]'); await pg.wait_for_timeout(3000)
        await pg.click('[data-e=templates]'); await pg.wait_for_timeout(400)
        await pg.screenshot(path='/home/claude/shots/tpl_dialog.png')
        names = await pg.evaluate("() => [...document.querySelectorAll('.dialog [data-d=tpl] b')].map(e => e.textContent)")
        print('templates', names)
        for i, n in enumerate(names):
            if i > 0:
                await pg.click('[data-e=templates]'); await pg.wait_for_timeout(300)
            await pg.click(f'.dialog [data-d=tpl][data-i="{i}"]'); await pg.wait_for_timeout(500)
            # replace confirmation when track already has pieces
            ask = await pg.evaluate("() => !!document.querySelector('.dialog, .confirm, .ask')")
            if i > 0:
                clicked = await pg.evaluate("() => { const b = [...document.querySelectorAll('button')].find(x => x.innerText.trim().toLowerCase() === 'replace'); if (b) { b.click(); return true } return false }")
                print('  confirm shown:', clicked)
                await pg.wait_for_timeout(600)
            r = await pg.evaluate("() => { const e = window.__game.editor; const v = e.validation; return {n: e.track.pieces.length, name: e.track.name, ok: v.ok, circuit: v.route && v.route.circuit, hist: e.history.length} }")
            print(n, r)
        await pg.keyboard.press('KeyF'); await pg.wait_for_timeout(800)
        await pg.screenshot(path='/home/claude/shots/tpl_loaded.png')
        await pg.keyboard.down('Control'); await pg.keyboard.press('KeyZ'); await pg.keyboard.up('Control'); await pg.wait_for_timeout(500)
        print('after undo', await pg.evaluate("() => ({n: window.__game.editor.track.pieces.length})"))
        print('errors', errs)
asyncio.run(main())
