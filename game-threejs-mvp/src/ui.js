const $=id=>document.getElementById(id);
export class UI {
  constructor(actions){
    $('mode').onclick=actions.mode;$('reset').onclick=actions.reset;
    $('rematch').onclick=actions.reset;$('mute').onclick=actions.mute;
  }
  update(ai,finished){
    $('mode').textContent='Chế độ · '+(ai?'AI':'2P');
    $('end').hidden=!finished;
    if(finished)$('result').textContent=finished;
  }
  notice(text){$('notice').textContent=text;}
  mute(enabled){$('mute').textContent='Âm thanh · '+(enabled?'Bật':'Tắt');}
  metrics(hz,frames){$('metrics').textContent='Mô phỏng 60 Hz · render '+hz+' fps · '+frames+' ticks';}
}

