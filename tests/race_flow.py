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
        pg.on('console', lambda m: logs.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
        await pg.goto(URL); await pg.wait_for_timeout(5000)
        await pg.evaluate("() => localStorage.clear()")
        await pg.click('[data-a=career]'); await pg.wait_for_timeout(800)
        await pg.screenshot(path=OUT+'11_career.png')
        await pg.click('[data-a=play][data-id=c1]'); await pg.wait_for_timeout(1500)
        await pg.evaluate("() => { window.__game.debugAuto = true; }")
        shot = 0
        for i in range(90):
            await pg.wait_for_timeout(1000)
            st = await pg.evaluate("() => { const g = window.__game; return {phase: g.phase, t: g.race.time, res: !!document.querySelector('.results'), y: g.car.pos.y, up: g.car.up.y} }")
            if i in (8, 14) : await pg.screenshot(path=OUT+f'12_race_{i}.png')
            if st['res']: break
        print('END', st)
        await pg.screenshot(path=OUT+'13_results.png')
        txt = await pg.evaluate("() => document.querySelector('.results')?.innerText")
        print('RESULTS:', txt and txt.replace('\n',' | '))
        await pg.click('[data-a=save]'); await pg.wait_for_timeout(300)
        await pg.click('[data-a=replay]'); await pg.wait_for_timeout(3000)
        await pg.screenshot(path=OUT+'14_replay.png')
        await pg.evaluate("() => { const r = window.__game.replay; r.t = r.play.duration * 0.5; }"); await pg.wait_for_timeout(1500)
        await pg.screenshot(path=OUT+'15_replay_mid.png')
        await pg.click('[data-a=exit]'); await pg.wait_for_timeout(1500)
        print('after replay exit', await pg.evaluate("() => ({state: window.__game.state, res: !!document.querySelector('.results')})"))
        await pg.click('[data-a=retry]'); await pg.wait_for_timeout(5000)
        print('retry w/ ghost', await pg.evaluate("() => ({ghost: !!window.__game.ghost, phase: window.__game.phase})"))
        await pg.wait_for_timeout(5000)
        await pg.screenshot(path=OUT+'16_ghost.png')
        print('profile', await pg.evaluate("() => localStorage.getItem('stuntsReborn.v1.profile')"))
        print('replays', await pg.evaluate("() => JSON.parse(localStorage.getItem('stuntsReborn.v1.replays')||'[]').length"))
        print('\n'.join(logs[:20]))
        await b.close()
asyncio.run(main())
