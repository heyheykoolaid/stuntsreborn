import asyncio
from playwright.async_api import async_playwright
URL = 'file:///home/claude/stunts-reborn/dist/index.html'
OUT = '/home/claude/shots/'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width':1280,'height':720})
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(5000)
        await pg.evaluate("() => localStorage.clear()")
        await pg.evaluate("() => { const g = window.__game; g.startSession({mode:'timetrial', track: window.__career.find(t => t.id === 'c6')}); }")
        await pg.wait_for_timeout(1500)
        await pg.evaluate("() => { window.__game.debugAuto = true; }")
        seen = []
        for i in range(400):
            await pg.wait_for_timeout(250)
            t = await pg.evaluate("() => document.querySelector('#hCenter')?.innerText || ''")
            if t and t not in seen:
                seen.append(t); print(i, repr(t))
                if len(seen) == 2: await pg.screenshot(path=OUT+'stuntfx.png')
            if await pg.evaluate("() => !!document.querySelector('.results')"): break
        print('errors', errs)
asyncio.run(main())
