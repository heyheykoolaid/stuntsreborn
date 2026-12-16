import asyncio
from playwright.async_api import async_playwright
URL = 'file:///home/claude/stunts-reborn/dist/index.html'
OUT = '/home/claude/shots/'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width':1280,'height':720})
        logs = []
        pg.on('pageerror', lambda e: logs.append(f'PAGEERROR: {e}'))
        await pg.goto(URL); await pg.wait_for_timeout(5000)
        await pg.screenshot(path=OUT+'20_menu.png')
        await pg.click('[data-a=garage]'); await pg.wait_for_timeout(2500)
        await pg.screenshot(path=OUT+'21_garage.png')
        await pg.click('[data-a=pick][data-id=bruiser]'); await pg.wait_for_timeout(1500)
        await pg.click('[data-a=paint][data-c="#ffc21a"]'); await pg.wait_for_timeout(1500)
        await pg.screenshot(path=OUT+'22_garage2.png')
        await pg.click('[data-a=back]'); await pg.wait_for_timeout(1500)
        # Stunt Park loop, chase cam
        for idx, times, name in [(1, [5.6, 6.4, 7.1], 'park'), (4, [16, 20.5, 27.5], 'neon'), (2, [12], 'desert'), (3, [12, 21], 'alpine')]:
            await pg.evaluate(f"() => {{ const g = window.__game; g.settings.camera = 0; g.startSession({{mode:'free', track: window.__career[{idx}]}}); g.debugAuto = true; }}")
            t0 = 0
            for t in times:
                # wait until race time reaches t
                for _ in range(200):
                    rt = await pg.evaluate("() => window.__game.race.time")
                    if rt >= t: break
                    await pg.wait_for_timeout(150)
                await pg.screenshot(path=OUT+f'3_{name}_{t}.png')
            await pg.evaluate("() => window.__game.goMenu()"); await pg.wait_for_timeout(1000)
        print('\n'.join(logs[:20]))
        await b.close()
asyncio.run(main())
