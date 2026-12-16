import asyncio, json
from playwright.async_api import async_playwright
URL = 'file:///home/claude/stunts-reborn/dist/index.html'
OUT = '/home/claude/shots/p4_'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width':1280,'height':720})
        logs = []
        pg.on('pageerror', lambda e: logs.append(f'PAGEERROR: {e}'))
        pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
        await pg.goto(URL); await pg.wait_for_timeout(1500)
        prof = {"car":"vela","paints":{},"wheels":{},"medals":{"c1":"gold","c6":"silver","c2":"bronze","c7":"bronze"},"finished":{}}
        await pg.evaluate(f"() => {{ localStorage.clear(); localStorage.setItem('stuntsReborn.v1.profile', JSON.stringify({json.dumps(prof)})); }}")
        await pg.reload(); await pg.wait_for_timeout(5000)
        await pg.click('[data-a=career]'); await pg.wait_for_timeout(800)
        await pg.screenshot(path=OUT+'career.png', full_page=False)
        await pg.click('[data-a=back]'); await pg.wait_for_timeout(500)
        await pg.click('[data-a=stunts]'); await pg.wait_for_timeout(800)
        await pg.screenshot(path=OUT+'stunts.png')
        await pg.click('[data-a=play][data-i="1"]')  # First Flight on Ramp School
        await pg.wait_for_timeout(1500)
        await pg.evaluate("() => { window.__game.debugAuto = true; }")
        for i in range(80):
            await pg.wait_for_timeout(1000)
            if i == 10: await pg.screenshot(path=OUT+'challenge_hud.png')
            if await pg.evaluate("() => !!document.querySelector('.results')"): break
        await pg.screenshot(path=OUT+'challenge_results.png')
        print('RESULTS:', (await pg.evaluate("() => document.querySelector('.results')?.innerText")).replace('\n',' | '))
        await pg.click('[data-a=menu]'); await pg.wait_for_timeout(1000)
        # industrial showcase
        await pg.evaluate("() => { const g = window.__game; g.startSession({mode:'free', track: window.__career.find(t=>t.id==='c8')}); g.debugAuto = true; }")
        for t in (9, 30):
            for _ in range(200):
                if await pg.evaluate(f"() => window.__game.race.time >= {t}"): break
                await pg.wait_for_timeout(150)
            await pg.screenshot(path=OUT+f'industrial_{t}.png')
        await pg.evaluate("() => window.__game.goMenu()"); await pg.wait_for_timeout(800)
        await pg.click('[data-a=editor]'); await pg.wait_for_timeout(4000)
        opts = await pg.evaluate("() => [...document.querySelectorAll('#edEnv option')].map(o => (o.disabled?'X ':'')+o.textContent)")
        print('ENV OPTIONS', opts)
        print('\n'.join(logs[:20]))
        await b.close()
asyncio.run(main())
