! ITQ powder-pattern CLI. The numerical routines remain in the supplied DIFFaX source.
module spectrum_io
  use iso_fortran_env, only : real64, iostat_end
  use, intrinsic :: ieee_arithmetic
  implicit none
contains
  subroutine export_csv(filename)
    character(*),intent(in) :: filename
    integer :: src, dest, status, count
    real(real64) :: row(3), previous
    character(256) :: line
    open(newunit=src, file=filename, status='old', action='read')
    open(newunit=dest, file='spectrum.csv', status='new', action='write')
    write(dest,'(a)') 'two_theta_deg,intensity,broadened'
    previous = -huge(previous)
    count = 0
    do
      read(src,'(a)',iostat=status) line
      if (status == iostat_end) exit
      if (status /= 0) error stop 'Read failed'
      read(line,*,iostat=status) row
      if (status /= 0) error stop 'Expected three SPC columns, including instrumental broadening'
      if (.not.all(ieee_is_finite(row))) error stop 'Non-finite value'
      if (row(1) <= previous) error stop 'Angles must increase'
      previous = row(1)
      write(dest,'(f0.6,",",es23.15e3,",",es23.15e3)') row
      count = count+1
    end do
    close(src)
    close(dest)
    if (count < 2) error stop 'No usable diffraction pattern'
    print '(a,i0)', 'Exported points: ', count
  end subroutine
end module

program powder
  use spectrum_io
  implicit none
  interface
    subroutine itq_kernel(fname,spc,ok)
      character(31) :: fname, spc
      logical :: ok
    end subroutine
  end interface
  character(31) :: filename,spc
  integer :: stat
  logical :: ok, exists
  if(command_argument_count() /= 1) error stop 'Usage: powder input.dat  (isolated job folder, data.sfc required)'
  call get_command_argument(1, filename, status=stat)
  if(stat/=0 .or. len_trim(filename)<5) error stop 'Expected short DAT filename'
  if(index(filename,'/')/=0 .or. index(filename,achar(92))/=0) error stop 'Use a local filename'
  if(filename(len_trim(filename)-3:len_trim(filename))/='.dat') error stop 'Expected .dat'
  inquire(file='spectrum.csv',exist=exists)
  if(exists) error stop 'Refusing to replace spectrum.csv'
  inquire(file=filename,exist=exists)
  if(.not.exists) error stop 'Input file not found'
  inquire(file='data.sfc',exist=exists)
  if(.not.exists) error stop 'Missing data.sfc'
  call itq_kernel(filename,spc,ok)
  if (.not.ok) error stop 'Legacy calculation failed'
  call export_csv(spc)
end program
