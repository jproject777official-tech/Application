<?php
$prompt=isset($_GET['prompt'])?trim((string)$_GET['prompt']):'educational illustration';
$width=max(100,min(isset($_GET['width'])?(int)$_GET['width']:400,1600));
$height=max(100,min(isset($_GET['height'])?(int)$_GET['height']:300,1200));
$clean=preg_replace('/[^a-zA-Z0-9\s.,!?-]/','',$prompt);$clean=substr(trim($clean),0,120);if($clean==='')$clean='educational illustration';
$primary='https://image.pollinations.ai/prompt/'.rawurlencode($clean.' minimal educational illustration child friendly').'?width='.$width.'&height='.$height.'&nologo=true';
$fallback='https://placehold.co/'.$width.'x'.$height.'/285078/ffffff.png?text='.urlencode('Gambar Ilustrasi: '.wordwrap($clean,25,"\n"));
function fetchImage(string $url,int $timeout=15):array{$ch=curl_init($url);curl_setopt_array($ch,[CURLOPT_RETURNTRANSFER=>true,CURLOPT_FOLLOWLOCATION=>true,CURLOPT_SSL_VERIFYPEER=>true,CURLOPT_SSL_VERIFYHOST=>2,CURLOPT_USERAGENT=>'MadrasahAI/1.0',CURLOPT_TIMEOUT=>$timeout,CURLOPT_CONNECTTIMEOUT=>8,CURLOPT_MAXREDIRS=>3]);$data=curl_exec($ch);$code=(int)curl_getinfo($ch,CURLINFO_HTTP_CODE);$type=(string)curl_getinfo($ch,CURLINFO_CONTENT_TYPE);curl_close($ch);return[$data,$code,$type];}
[$data,$code,$type]=fetchImage($primary);if($data!==false&&$code===200&&strpos(strtolower($type),'image/')===0){header('Content-Type: '.$type);header('Cache-Control: public,max-age=86400');echo $data;exit;}
[$data,$code]=fetchImage($fallback,10);if($data!==false&&$code===200){header('Content-Type: image/png');header('Cache-Control: public,max-age=3600');echo $data;exit;}
header('Content-Type: image/svg+xml; charset=UTF-8');echo '<svg xmlns="http://www.w3.org/2000/svg" width="'.$width.'" height="'.$height.'"><rect width="100%" height="100%" fill="#eee"/><text x="50%" y="50%" font-family="Arial" font-size="20" fill="#666" text-anchor="middle" dominant-baseline="middle">Gambar Ilustrasi</text></svg>';
