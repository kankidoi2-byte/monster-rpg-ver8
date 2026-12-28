"""Offline regression tests with fabricated metadata and a throwaway Git repository."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

root = Path(__file__).resolve().parents[1]
safe = '123+tester@users.noreply.github.com'
bad = 'private@example.invalid'

with tempfile.TemporaryDirectory() as tmp:
    path = Path(tmp)
    (path/'tools').mkdir()
    for name in ['check-commit-privacy.py', 'configure-commit-privacy.sh']:
        shutil.copy(root/'tools'/name, path/'tools')
    def run(*cmd, stdin='', fail=False, **env):
        result = subprocess.run(cmd, cwd=path, input=stdin, text=True, capture_output=True,
            env={**os.environ, 'GIT_CONFIG_GLOBAL':os.devnull,'GIT_CONFIG_NOSYSTEM':'1', **env})
        assert bool(result.returncode) == fail, (cmd[0], result.returncode)
        assert bad not in result.stdout + result.stderr
        return result.stdout.strip()
    def git(*args,**kw):
        return run('git',*args,**kw)
    git('init','-q','-b','main')
    run('sh','tools/configure-commit-privacy.sh',bad,fail=True)
    run('sh','tools/configure-commit-privacy.sh',safe)
    run('sh','tools/configure-commit-privacy.sh',safe,fail=True)
    git('commit','-qm','baseline','--allow-empty',GIT_AUTHOR_EMAIL=bad)
    base=git('rev-parse','HEAD')
    git('update-ref','refs/remotes/origin/main',base)
    def make(msg='test',**env):
        git('commit','-qm',msg,'--allow-empty',**env)
        return git('rev-parse','HEAD')
    def push(tip,old='0'*40,blocked=True):
        return run('.git/hooks/pre-push','origin','local',stdin=f'HEAD {tip} refs/heads/test {old}\n',fail=blocked)
    first=make()
    push(first,blocked=False)
    push(make('Co-authored-by: Test <'+safe+'>'),first,False)
    last=git('rev-parse','HEAD')
    for msg,env in [('test',{'GIT_AUTHOR_EMAIL':bad}),('test',{'GIT_COMMITTER_EMAIL':bad}),
                    ('Co-authored-by: Test <'+bad+'>',{}),('contact '+bad,{}),
                    ('test',{'GIT_AUTHOR_EMAIL':'x@users.noreply.github.com.invalid'})]:
        tip=make(msg,**env)
        push(tip,last)
        last=tip
    clean=make()
    push(clean)
    push(clean,last,False)
    push(first,clean)
    push('0'*40,clean)
    print('PASS: existing history, safe commits, both identities, body/trailers, hidden earlier commit, ref safety')
