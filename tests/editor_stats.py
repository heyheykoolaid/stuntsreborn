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
        print('empty:', await pg.evaluate("() => document.querySelector('#edSide').innerText.split('Track')[1]?.slice(0,160)"))
        for tid in ['c1','c12']:
            await pg.evaluate("(id) => { const e = window.__game.editor; e.track = JSON.parse(JSON.stringify(window.__career.find(t => t.id === id))); e.rebuild(true); e.refreshSide(); }", tid)
            await pg.wait_for_timeout(800)
            print(tid, await pg.evaluate("() => { const t = document.querySelector('#edSide').innerText; return t.slice(t.indexOf('TRACK'), t.indexOf('CONTROLS')) }"))
        await pg.keyboard.press('KeyF'); await pg.wait_for_timeout(800)
        await pg.screenshot(path='/home/claude/shots/editor_stats.png')
        print('errors', errs)
asyncio.run(main())
