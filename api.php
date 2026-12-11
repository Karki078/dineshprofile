<?php
// Admin back end for ordinary PHP hosting (cPanel etc.). Same job as server.js.
header('Content-Type: application/json'); header('Cache-Control: no-store'); header('X-Content-Type-Options: nosniff');
$D=__DIR__.'/data'; $UP=__DIR__.'/uploads'; $CF="$D/content.json"; $AF="$D/admin.json"; $KF="$D/secret.key"; $FF="$D/fails.json";
@mkdir($D,0755,true); @mkdir($UP,0755,true);
function out($c,$o){http_response_code($c);echo json_encode($o);exit;}
if(!file_exists($KF))file_put_contents($KF,bin2hex(random_bytes(32)));
if(!file_exists($AF))file_put_contents($AF,json_encode(['username'=>'admin','hash'=>password_hash('Admin@123',PASSWORD_DEFAULT),'isDefault'=>true]));
$key=trim(file_get_contents($KF)); $a=json_decode(file_get_contents($AF),true);
$ver=substr(md5($a['hash']),0,10);
function mk($key,$ver){$p=(time()+8*3600).'.'.$ver;return $p.'.'.hash_hmac('sha256',$p,$key);}
function authed($key,$ver){$t=$_SERVER['HTTP_X_AUTH']??'';$x=explode('.',$t);
 return count($x)===3&&$x[1]===$ver&&(int)$x[0]>time()&&hash_equals(hash_hmac('sha256',$x[0].'.'.$x[1],$key),$x[2]);}
$r=$_GET['r']??''; $m=$_SERVER['REQUEST_METHOD']; $in=file_get_contents('php://input');
if($r==='content'&&$m==='GET'){if(!file_exists($CF))out(404,['error'=>'No content']);readfile($CF);exit;}
if($r==='login'&&$m==='POST'){
 $ip=md5($_SERVER['REMOTE_ADDR']??'');$f=@json_decode(@file_get_contents($FF),true)?:[];$e=$f[$ip]??['n'=>0,'t'=>time()];
 if(time()-$e['t']>900)$e=['n'=>0,'t'=>time()];
 if($e['n']>=8)out(429,['error'=>'Too many attempts. Try again in 15 minutes.']);
 $b=json_decode($in,true)?:[];
 if(hash_equals($a['username'],(string)($b['username']??''))&&password_verify((string)($b['password']??''),$a['hash'])){unset($f[$ip]);file_put_contents($FF,json_encode($f));out(200,['token'=>mk($key,$ver)]);}
 $e['n']++;$f[$ip]=$e;file_put_contents($FF,json_encode($f));out(401,['error'=>'Wrong username or password.']);
}
if(!authed($key,$ver))out(401,['error'=>'Please log in.']);
if($r==='me')out(200,['isDefault'=>!empty($a['isDefault'])]);
if($r==='logout')out(200,['ok'=>1]);
if($r==='content'&&$m==='POST'){
 if(strlen($in)>3000000)out(400,['error'=>'Too large']);
 $j=json_decode($in,true);if(!is_array($j))out(400,['error'=>'Bad data']);
 file_put_contents($CF,$in,LOCK_EX);out(200,['ok'=>1]);
}
if($r==='upload'&&$m==='POST'){
 $ext=strtolower(pathinfo($_GET['name']??'',PATHINFO_EXTENSION));
 if(!in_array($ext,['png','jpg','jpeg','webp','gif','pdf','mp4','webm']))out(400,['error'=>'Only PNG, JPG, WEBP, GIF, PDF, MP4 or WEBM files are allowed.']);
 if(!strlen($in))out(400,['error'=>'Empty file (your host may limit upload size)']);
 $n=bin2hex(random_bytes(8)).'.'.$ext;file_put_contents("$UP/$n",$in);out(200,['url'=>'uploads/'.$n]);
}
if($r==='account'&&$m==='POST'){
 $b=json_decode($in,true)?:[];
 if(!password_verify((string)($b['current']??''),$a['hash']))out(400,['error'=>'Current password is wrong.']);
 if(strlen((string)($b['username']??''))<3)out(400,['error'=>'Username must be at least 3 characters.']);
 if(strlen((string)($b['password']??''))<8)out(400,['error'=>'New password must be at least 8 characters.']);
 if($b['password']==='Admin@123')out(400,['error'=>'Please choose a different password from the default one.']);
 $n=['username'=>$b['username'],'hash'=>password_hash($b['password'],PASSWORD_DEFAULT),'isDefault'=>false];
 file_put_contents($AF,json_encode($n));out(200,['ok'=>1,'token'=>mk($key,substr(md5($n['hash']),0,10))]);
}
out(404,['error'=>'Not found']);
