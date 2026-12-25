* Thin fixed-form adapter for the archived two-layer ITQ cases.
* Per process: one simulation. COMMON blocks never span different jobs.
      subroutine itq_kernel(fname,spcname,ok)
      include 'DIFFaX.par'
      include 'DIFFaX.inc'
      character*31 fname,spcname
      character*96 scan
      logical custom
      logical ok,ending,RDFILE,SFC,GET_G,GETLAY
      external RDFILE,SFC,GET_G,GETLAY
      PI = FOUR * atan(ONE)
      PI2 = TWO * PI
      DEG2RAD = PI / ONE_EIGHTY
      RAD2DEG = ONE_EIGHTY / PI
      sfname = 'data.sfc'
      cntrl = 99
      CFile = .true.
      DoDatdump = .false.
      DoSymDump = .false.
      ending = .false.
      ok = .true.
* Supply just the legacy READs used by GETFIL and GOSPEC.
      open(unit=cntrl,status='scratch',form='formatted')
      write(cntrl,'(a)') trim(fname)
      scan='4 40 0.02'
      inquire(file='scan.dif',exist=custom)
      if (custom) then
        open(89,file='scan.dif',status='old',action='read')
        read(89,'(a)') scan
        close(89)
      endif
      write(cntrl,'(a)') trim(scan)
      write(cntrl,'(a)') '1'
      write(cntrl,'(a)') '1'
      rewind(cntrl)
      call GETFIL(fname,ok,ending)
      if (ending) ok=.false.
      if (ok) ok=RDFILE(fname)
      if (ok) ok=SFC()
      if (ok) ok=GET_G()
      if (ok.and.rndm) ok=GETLAY()
      if (ok) call SPHCST()
      if (ok) call DETUN()
      if (ok) call OPTIMZ(fname,ok)
      if (ok) call GOSPEC(fname,spcname,ok)
      close(cntrl)
      end
