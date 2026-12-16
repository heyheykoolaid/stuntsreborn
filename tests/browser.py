import asyncio, sys, json
from playwright.async_api import async_playwright
URL = 'file:///home/claude/stunts-reborn/dist/index.html'
OUT = '/home/claude/shots/'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--autoplay-policy=no-user-gesture-required'])
        pg = await b.new_page(viewport={'width':1280,'height':720})
        logs = []
        pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}'))
        pg.on('pageerror', lambda e: logs.append(f'PAGEERROR: {e}'))
        await pg.goto(URL)
        await pg.wait_for_timeout(6000)
        await pg.screenshot(path=OUT+'01_menu.png')
        steps = sys.argv[1:] if len(sys.argv) > 1 else ['quick']
        for s in steps:
            if s == 'quick':
                await pg.click('[data-a=quick]')
                await pg.wait_for_timeout(2500)
                await pg.screenshot(path=OUT+'02_countdown.png')
                await pg.keyboard.down('KeyW')
                await pg.wait_for_timeout(5000)
                await pg.screenshot(path=OUT+'03_driving.png')
                await pg.wait_for_timeout(3000)
                await pg.screenshot(path=OUT+'04_driving2.png')
                await pg.keyboard.up('KeyW')
                st = await pg.evaluate("() => { const g = window.__game; return {state: g.state, phase: g.phase, t: g.race?.time, pos: g.car?.pos.toArray(), speed: g.car?.speed, fps: g.fps} }")
                print('RACE', st)
                await pg.keyboard.press('Escape')
                await pg.wait_for_timeout(600)
                await pg.screenshot(path=OUT+'05_pause.png')
                await pg.click('[data-a=quit]')
                await pg.wait_for_timeout(1500)
            if s == 'editor':
                await pg.click('[data-a=editor]')
                await pg.wait_for_timeout(5000)
                await pg.screenshot(path=OUT+'06_editor.png')
            if s == 'garage':
                await pg.click('[data-a=garage]')
                await pg.wait_for_timeout(2500)
                await pg.screenshot(path=OUT+'07_garage.png')
        print('\n'.join(logs[:40]))
        await b.close()
asyncio.run(main())
