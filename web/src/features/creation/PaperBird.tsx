/** Independent folds let the two wings and split tail flex about the body. */
export function PaperBird() {
  return <svg className="creation-bird" viewBox="0 0 1000 720" fill="none">
    <defs>
      <linearGradient id="flight-tip" x1="15%" y1="20%" x2="95%" y2="72%">
        <stop stopColor="#fcfeff" /><stop offset=".26" stopColor="#bce9ff" />
        <stop offset=".68" stopColor="#55abff" /><stop offset="1" stopColor="#145bcc" />
      </linearGradient>
      <linearGradient id="flight-blue" x1="18%" y1="10%" x2="84%" y2="83%">
        <stop stopColor="#99e6ff" /><stop offset=".43" stopColor="#3897fb" />
        <stop offset="1" stopColor="#1041a2" />
      </linearGradient>
      <linearGradient id="flight-ice" x1="44%" y1="100%" x2="55%" y2="2%">
        <stop stopColor="#fffcf1" /><stop offset=".4" stopColor="#f4fbff" /><stop offset="1" stopColor="#7ebffe" />
      </linearGradient>
      <linearGradient id="flight-far" x1="10%" y1="100%" x2="66%" y2="10%">
        <stop stopColor="#1c64c4" /><stop offset=".46" stopColor="#7bcaff" />
        <stop offset=".82" stopColor="#d7f2ff" /><stop offset="1" stopColor="white" />
      </linearGradient>
      <linearGradient id="flight-throat" x1="0%" y1="80%" x2="62%" y2="0%">
        <stop stopColor="#408ae1" /><stop offset=".52" stopColor="#f6fcff" /><stop offset="1" stopColor="#9adfff" />
      </linearGradient>
      <linearGradient id="flight-gold" x1="5%" y1="50%" x2="100%" y2="65%">
        <stop stopColor="#fff9cd" /><stop offset=".58" stopColor="#ffb54b" /><stop offset="1" stopColor="#f2772f" />
      </linearGradient>
      <linearGradient id="flight-trail">
        <stop stopColor="#94ddff" stopOpacity="0" /><stop offset=".52" stopColor="#76c8ff" />
        <stop offset=".8" stopColor="#fff" /><stop offset="1" stopColor="#fff5d5" />
      </linearGradient>
      <path id="flight-flash" d="M0 -25Q2 -3 19 0Q2 1 0 25Q-2 2 -19 0Q-2 -3 0 -25Z" />
    </defs>

    <g className="creation-bird__far" stroke="#fff" strokeWidth="2" strokeOpacity=".68" strokeLinejoin="round">
      <path fill="url(#flight-far)" d="M619 419Q780 384 828 433Q765 515 603 450Z" />
      <path fill="url(#flight-far)" d="M633 385Q754 357 902 378Q808 482 652 433Z" />
      <path fill="url(#flight-far)" d="M643 367Q818 337 953 302Q844 445 661 409Z" />
      <path fill="url(#flight-far)" d="M661 358Q870 305 988 169Q908 391 654 386Z" />
      <path fill="url(#flight-ice)" d="M666 368Q859 307 927 211Q847 380 666 368Z" />
      <path fill="#2665cb" fillOpacity=".36" stroke="none" d="M646 365L865 340Q771 388 686 437Z" />
    </g>

    <g className="creation-bird__tail">
      <g stroke="url(#flight-trail)" strokeWidth="3" strokeLinecap="round">
        <path d="M-644 798C-369 722 -182 893 49 638Q126 555 285 552" />
        <path d="M-505 731C-183 648 -93 791 45 586Q136 471 237 521" opacity=".48" />
        <path d="M-562 921C-331 808 -57 912 91 672Q145 583 291 563" opacity=".7" />
        <path className="creation-bird__comet" pathLength="100" stroke="#fff" strokeWidth="6"
          d="M-644 798C-369 722 -182 893 49 638Q126 555 285 552" />
      </g>
      <g className="creation-bird__light" fill="#ffbb54">
        <use href="#flight-flash" x="-148" y="713" />
        <use href="#flight-flash" x="32" y="511" />
        <use href="#flight-flash" x="-361" y="836" />
        <circle cx="-49" cy="782" r="6" /><circle cx="-214" cy="814" r="5" />
        <circle cx="24" cy="727" r="5" /><circle cx="-65" cy="561" r="4" />
      </g>
      <path fill="url(#flight-gold)" d="M572 389Q424 553 279 545T2 692Q94 571 263 589T572 389Z" />
      <path fill="url(#flight-tip)" d="M572 398C434 496 386 509 248 502Q99 490 8 600C167 463 389 650 572 398Z" />
      <path fill="url(#flight-throat)" d="M568 409Q464 537 319 559Q202 586 141 701Q212 626 335 613T568 409Z" />
      <path fill="url(#flight-tip)" d="M578 408Q481 568 316 589Q485 594 578 408Z" />
      <path fill="url(#flight-blue)" d="M584 370Q464 540 366 646Q460 595 584 400Z" />
      <path stroke="white" strokeWidth="3" d="M512 463Q374 561 211 534" />
    </g>

    <path fill="url(#flight-throat)" d="M408 582Q498 431 638 317L791 221Q731 277 720 370Q712 480 408 582Z" />
    <path fill="url(#flight-far)" d="M501 557L765 237Q690 405 575 477Z" />
    <path fill="url(#flight-ice)" d="M494 584Q605 473 735 262Q704 490 494 584Z" />
    <path fill="#276acd" d="M444 484L553 314L709 303L527 475L352 564Z" />
    <path fill="url(#flight-tip)" d="M331 604L511 405Q578 366 651 307L776 217Q685 396 548 489Z" />
    <path fill="url(#flight-blue)" d="M549 337Q630 321 668 257Q716 185 794 217L724 261Q622 335 549 337Z" />
    <path fill="url(#flight-ice)" d="M579 327Q651 310 701 256Q735 222 792 217Q691 263 650 310Z" />
    <path fill="#1856aa" d="M760 224Q808 198 865 193L781 236Z" />
    <path fill="#effcff" d="M783 211Q829 192 865 193L778 220Z" />
    <path stroke="#f4fbff" strokeWidth="2.2" d="M333 603L547 489L766 227" />

    <g className="creation-bird__near" stroke="#f5faff" strokeWidth="2.2" strokeOpacity=".8" strokeLinejoin="round">
      <path fill="url(#flight-gold)" d="M579 407Q427 370 263 419Q408 505 579 407Z" />
      <path fill="url(#flight-tip)" d="M550 419Q450 414 222 416Q358 340 460 259Z" />
      <path fill="url(#flight-ice)" d="M508 356Q264 480 128 352Q277 347 445 219Z" />
      <path fill="url(#flight-tip)" d="M502 276Q205 417 59 261Q204 254 371 203Z" />
      <path fill="url(#flight-tip)" d="M484 255Q160 347 45 148Q319 218 417 192Z" />
      <path fill="url(#flight-tip)" d="M486 242Q176 243 80 54L439 200Z" />
      <path fill="url(#flight-blue)" d="M480 228Q237 175 171 5Q325 134 436 187Z" />
      <path fill="url(#flight-tip)" d="M279 50Q372 130 463 205L480 228Q355 174 279 50Z" />
      <path fill="url(#flight-blue)" d="M239 117Q426 160 488 236L660 316Q601 373 553 431L478 259Q435 192 239 117Z" />
      <path fill="url(#flight-ice)" d="M238 117Q457 145 537 241Q597 310 660 316Q547 302 440 211Q374 157 238 117Z" />
      <path fill="#b5efff" fillOpacity=".42" stroke="none" d="M473 241Q499 329 549 427L452 276Q427 241 350 222Z" />
    </g>
  </svg>;
}
