import asyncio
from playwright.async_api import async_playwright
URL = 'file:///home/claude/stunts-reborn/dist/index.html'
OUT = '/home/claude/shots/p5_'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width':1280,'height':720})
        logs = []
        pg.on('pageerror', lambda e: logs.append(f'PAGEERROR: {e}'))
        pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
        await pg.goto(URL); await pg.wait_for_timeout(4000)
        await pg.evaluate("() => { const g = window.__game; g.startSession({mode:'free', track: window.__career.find(t=>t.id==='c5')}); g.debugAuto = true; }")
        for _ in range(100):
            if await pg.evaluate("() => window.__game.race.time >= 6"): break
            await pg.wait_for_timeout(150)
        await pg.screenshot(path=OUT+'neon.png')
        # crash test on First Gear: steer into the barrier repeatedly
        await pg.evaluate("() => { const g = window.__game; g.debugAuto = false; g.startSession({mode:'free', track: window.__career[0]}); }")
        await pg.wait_for_timeout(1500)
        await pg.keyboard.down('KeyW'); await pg.wait_for_timeout(2500); await pg.keyboard.down('KeyD'); await pg.wait_for_timeout(1500); await pg.keyboard.up('KeyD'); await pg.keyboard.down('KeyA'); await pg.wait_for_timeout(2500)
        await pg.keyboard.up('KeyA'); await pg.keyboard.up('KeyW')
        await pg.wait_for_timeout(1500)
        await pg.evaluate("() => { const g = window.__game; g.cam.mode = 4; }")
        # orbit view around the car to see dents
        await pg.evaluate("() => { const g = window.__game; g.state = 'garage'; }")
        await pg.wait_for_timeout(1200)
        await pg.screenshot(path=OUT+'dents1.png')
        await pg.wait_for_timeout(3500)
        await pg.screenshot(path=OUT+'dents2.png')
        print(await pg.evaluate("() => ({rough: window.__game.carVis.paint.roughness, dented: window.__game.carVis.body.children.filter(m=>m.userData.orig).length})"))
        print('\n'.join(logs[:10]))
        await b.close()
asyncio.run(main())
