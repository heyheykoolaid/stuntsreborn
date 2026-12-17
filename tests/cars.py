import asyncio, sys
from playwright.async_api import async_playwright
URL = 'file:///home/claude/stunts-reborn/dist/index.html'
OUT = '/home/claude/shots/car_'
CARS = sys.argv[1].split(',') if len(sys.argv) > 1 else ['vela','bruiser','kestrel','regent','strada','apex','wraith']
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width':1000,'height':600})
        logs = []
        pg.on('pageerror', lambda e: logs.append(f'PAGEERROR: {e}'))
        pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
        await pg.goto(URL); await pg.wait_for_timeout(3000)
        await pg.evaluate("() => window.__game.goGarage()"); await pg.wait_for_timeout(800)
        await pg.add_style_tag(content='#ui{display:none!important}')
        for c in CARS:
            await pg.evaluate(f"() => {{ const g = window.__game; g.profile.car = '{c}'; g.refreshGarageCar(); }}")
            for k, ang in enumerate([0.75, 2.4]):
                await pg.evaluate(f"() => {{ window.__game.garageSpin = {ang} / 0.35; }}")
                await pg.wait_for_timeout(700)
                await pg.screenshot(path=f'{OUT}{c}_{k}.png')
        # cockpit + chase in a free drive
        await pg.evaluate("() => { const g = window.__game; for (const t of window.__career) g.profile.medals[t.id] = 'gold'; }")
        for c in (CARS[:3] if len(sys.argv) < 3 else CARS):
            await pg.evaluate(f"() => {{ const g = window.__game; g.profile.car = '{c}'; g.startSession({{mode:'free', track: window.__career[0]}}); }}")
            await pg.wait_for_timeout(2500)
            await pg.evaluate("() => { window.__game.debugAuto = true; }")
            await pg.wait_for_timeout(2500)
            await pg.evaluate("() => { window.__game.cam.mode = 3; }")
            await pg.wait_for_timeout(900)
            await pg.screenshot(path=f'{OUT}{c}_cockpit.png')
            await pg.evaluate("() => { window.__game.cam.mode = 0; }")
            await pg.wait_for_timeout(900)
            await pg.screenshot(path=f'{OUT}{c}_chase.png')
        print('\n'.join(logs[:10]))
        await b.close()
asyncio.run(main())
