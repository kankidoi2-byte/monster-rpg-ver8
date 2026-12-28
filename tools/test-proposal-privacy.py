"""Run the actual shell step without a token or network."""
from pathlib import Path
import subprocess
import os
import tempfile
import re

workflow = (Path(__file__).resolve().parents[1]/'.github/workflows/propose-deploy.yml').read_text()
section = workflow.split('id: plan\n',1)[1].split('\n      - name:',1)[0]
step='\n'.join(line[10:] for line in section.split('run: |\n',1)[1].splitlines())
assert all(phrase not in step for phrase in ('git log','git show','git diff --name','--pretty','@'))
with tempfile.TemporaryDirectory() as td:
    path=Path(td)
    repo=path/'source'
    repo.mkdir()
    (path/'deployment').mkdir()
    out=path/'out'
    report=path/'pr-body.md'
    pin=path/'deployment/source-ref.txt'
    def git(*args):
        return subprocess.check_output(['git','-c','user.name=Test','-c','user.email=private@example.invalid',*args],cwd=repo,text=True).strip()
    git('init','-q','-b','main')
    def commit(filename):
        (repo/filename).write_text('test')
        git('add','.')
        git('commit','-qm','Private subject and hidden@example.invalid')
        git('update-ref','refs/remotes/origin/main','HEAD')
        return git('rev-parse','HEAD')
    def plan(tip,base,expect):
        pin.write_text(base+'\n')
        out.write_text('')
        report.unlink(missing_ok=True)
        proc=subprocess.run(['bash','-eo','pipefail','-c',step],cwd=path,text=True,
            env={**os.environ,'SHA':tip,'GITHUB_OUTPUT':str(out)},capture_output=True)
        assert (proc.returncode==0) == (expect is not None)
        if expect is not None:
            assert 'needed='+str(expect).lower() in out.read_text()
        assert report.exists()==(expect is True)
        if expect:
            data=report.read_text()
            assert re.findall('[a-f0-9]{40}',data)==[base,tip]
            assert all(x not in data for x in ['example','Private','@','github.com','source-ref','secret'])
            assert not proc.stderr
    base=commit('README')
    plain=commit('tools.txt')
    (repo/'js').mkdir()
    tip=commit('js/private-secret@example.invalid.js')
    plan(plain,base,False)
    plan(tip,base,True)
    plan(tip,tip,False)
    plan(base,tip,None)
    plan(tip,'invalid',None)
    print('PASS: no-op, runtime, duplicate, rollback, invalid pin, no leaked paths/messages')
